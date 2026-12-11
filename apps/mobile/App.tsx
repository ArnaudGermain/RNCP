import { collect, pendingUploads, syncUploads } from "./attachments";
import { addNetworkStateListener } from "expo-network";
import * as SecureStore from "expo-secure-store";
import { SQLiteProvider, useSQLiteContext } from "expo-sqlite";
import { Component, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import {
  AppState, FlatList, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, TextInput, View,
} from "react-native";
import {
  ApiError, apiUrl, initialize, localMissions, request, saveReport, scopeOf, sessionKey, synchronize, type Session,
} from "./missions";

class StorageBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    return this.state.failed ? <Text style={styles.notice}>Stockage local indisponible.</Text> : this.props.children;
  }
}

function Button({ label, action, disabled = false, secondary = false }: {
  label: string; action: () => void; disabled?: boolean; secondary?: boolean;
}) {
  return (
    <Pressable accessibilityRole="button" disabled={disabled} onPress={action}
      style={[styles.button, secondary && styles.secondary, disabled && styles.disabled]}>
      <Text style={[styles.buttonText, secondary && styles.secondaryText]}>{label}</Text>
    </Pressable>
  );
}

function Login({ previous, connected, cancel }: {
  previous: Session | null; connected: (session: Session) => void; cancel?: () => void;
}) {
  const [entrepriseId, setEntreprise] = useState(previous?.entrepriseId ?? "");
  const [email, setEmail] = useState(previous?.email ?? "");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function connect() {
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      const credentials = await request<{ accessToken: string; expiresIn: number }>("/auth/login", undefined, "POST", {
        entrepriseId: entrepriseId.trim(), email: email.trim(), password,
      });
      const account = await request<{ id: string; entrepriseId: string; email: string; role: string }>("/auth/me", credentials.accessToken);
      if (account.role !== "TECHNICIEN") {
        setMessage("Cette application est réservée aux techniciens.");
        return;
      }
      const session = {
        id: account.id, entrepriseId: account.entrepriseId, email: account.email,
        token: credentials.accessToken, expiresAt: Date.now() + credentials.expiresIn * 1000,
      };
      await SecureStore.setItemAsync(sessionKey, JSON.stringify(session));
      connected(session);
    } catch (error) {
      setMessage(error instanceof ApiError && error.status < 500
        ? "Identifiant d’entreprise, e-mail ou mot de passe incorrect."
        : "Connexion impossible. Vérifiez le réseau et l’adresse de l’API.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <KeyboardAvoidingView style={styles.login} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <Text accessibilityRole="header" style={styles.title}>Espace technicien</Text>
      {(!apiUrl || message) && <Text accessibilityLiveRegion="polite" style={styles.notice}>{message || "Adresse de l’API à configurer."}</Text>}
      <Text style={styles.label}>Identifiant d’entreprise</Text>
      <TextInput accessibilityLabel="Identifiant d’entreprise" style={styles.input} value={entrepriseId} onChangeText={setEntreprise} autoCapitalize="none" maxLength={36} />
      <Text style={styles.label}>Adresse e-mail</Text>
      <TextInput accessibilityLabel="Adresse e-mail" style={styles.input} value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" />
      <Text style={styles.label}>Mot de passe</Text>
      <TextInput accessibilityLabel="Mot de passe" style={styles.input} value={password} onChangeText={setPassword} secureTextEntry autoComplete="current-password" />
      <Button label={busy ? "Connexion…" : "Se connecter"} action={() => void connect()} disabled={!apiUrl || busy || !entrepriseId.trim() || !email.trim() || !password} />
      {cancel && <Button label="Retour aux missions locales" action={cancel} disabled={busy} secondary />}
    </KeyboardAvoidingView>
  );
}

const statuses: Record<string, string> = {
  A_PLANIFIER: "À planifier", PLANIFIEE: "Planifiée", EN_COURS: "En cours", TERMINEE: "Terminée", ANNULEE: "Annulée",
};

function MissionCard({ mission, submit, attach, files }: {
  mission: Awaited<ReturnType<typeof localMissions>>[number]; submit: (report: string) => Promise<void>;
  attach: (camera: boolean) => Promise<void>; files: string[];
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(false);
  const [fileError, setFileError] = useState("");
  const [picking, setPicking] = useState(false);
  async function addFile(camera: boolean) {
    if (picking) return;
    setPicking(true);
    setFileError("");
    try { await attach(camera); }
    catch (error) { setFileError(error instanceof Error ? error.message : "Ajout impossible."); }
    finally { setPicking(false); }
  }
  async function save() {
    if (draft === null || saving) return;
    setSaving(true);
    setError(false);
    try {
      await submit(draft.trim());
      setDraft(null);
    } catch {
      setError(true);
    } finally {
      setSaving(false);
    }
  }
  return (
    <View style={styles.card}>
      <Text style={styles.status}>{statuses[mission.statut] ?? mission.statut}</Text>
      <Text accessibilityRole="header" style={styles.cardTitle}>{mission.titre}</Text>
      {mission.planifieePour && <Text style={styles.description}>{new Date(mission.planifieePour).toLocaleString("fr-FR")}</Text>}
      {mission.description && <Text style={styles.description}>{mission.description}</Text>}
      {mission.pending && <Text style={styles.notice}>Enregistré sur cet appareil, en attente d’envoi.</Text>}
      <Text style={styles.label}>Compte rendu</Text>
      <TextInput accessibilityLabel={"Compte rendu · " + mission.titre} multiline maxLength={10000}
        style={[styles.input, styles.report]} placeholder="Observations et travaux réalisés" editable={!saving}
        value={draft ?? mission.compteRendu ?? ""} onChangeText={setDraft} />
      {error && <Text accessibilityLiveRegion="polite" style={styles.notice}>Enregistrement local impossible. Réessayez.</Text>}
      <Button label={saving ? "Enregistrement…" : "Enregistrer le compte rendu"}
        disabled={saving || draft === null || draft.trim() === (mission.compteRendu ?? "")} action={() => void save()} />
      <Text style={styles.label}>Pièces jointes</Text>
      {!!files.length && <Text style={styles.notice}>En attente : {files.join(", ")}</Text>}
      {!!fileError && <Text accessibilityLiveRegion="polite" style={styles.notice}>{fileError}</Text>}
      <Button label="Prendre une photo" secondary disabled={picking} action={() => void addFile(true)} />
      <Button label="Joindre un document" secondary disabled={picking} action={() => void addFile(false)} />
    </View>
  );
}

function Dashboard({ session, renew, logout }: { session: Session; renew: () => void; logout: () => Promise<void> }) {
  const db = useSQLiteContext();
  const scope = scopeOf(session);
  const [missions, setMissions] = useState<Awaited<ReturnType<typeof localMissions>>>([]);
  const [message, setMessage] = useState("Chargement des missions…");
  const [uploads, setUploads] = useState<Awaited<ReturnType<typeof pendingUploads>>>([]);
  const refreshUploads = useCallback(async () => setUploads(await pendingUploads(db, scope)), [db, scope]);
  const [expired, setExpired] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [detached, setDetached] = useState<Awaited<ReturnType<typeof synchronize>>["detached"]>([]);
  const controller = useRef<AbortController | null>(null);
  const refresh = useCallback(async () => setMissions(await localMissions(db, scope)), [db, scope]);

  const sync = useCallback(async () => {
    if (controller.current || expired) return;
    if (Date.now() >= session.expiresAt) {
      setExpired(true);
      setMessage("Session expirée. Reconnectez-vous pour synchroniser.");
      return;
    }
    const current = new AbortController();
    controller.current = current;
    setSyncing(true);
    try {
      const result = await synchronize(db, session, current.signal);
      const blockedFiles = await syncUploads(db, session, current.signal);
      if (current.signal.aborted) return;
      setDetached(result.detached);
      setMessage(blockedFiles ? blockedFiles + " pièce(s) jointe(s) en attente d’intervention. Copie locale conservée." : result.blocked ? result.blocked + " compte(s) rendu(s) refusé(s) par l’API. Copie locale conservée."
        : result.remaining ? result.remaining + " compte(s) rendu(s) en attente." : "Missions synchronisées.");
    } catch (error) {
      if (current.signal.aborted) return;
      if (error instanceof ApiError && error.status === 401) {
        setExpired(true);
        setMessage("Session expirée ou accès révoqué. Reconnectez-vous pour synchroniser.");
      } else {
        setMessage("Synchronisation indisponible. Les données locales restent accessibles.");
      }
    } finally {
      if (controller.current === current) {
        controller.current = null;
        setSyncing(false);
        void Promise.all([refresh(), refreshUploads()]).catch(() => setMessage("Lecture du stockage local impossible."));
      }
    }
  }, [db, expired, refresh, refreshUploads, session]);

  useEffect(() => {
    void Promise.all([refresh(), refreshUploads()]).catch(() => setMessage("Lecture du stockage local impossible."));
  }, [refresh, refreshUploads]);

  useEffect(() => {
    if (expired) return;
    void sync();
    const network = addNetworkStateListener(state => {
      if (state.isConnected && state.isInternetReachable !== false) void sync();
    });
    const app = AppState.addEventListener("change", state => { if (state === "active") void sync(); });
    const timer = setInterval(() => { if (AppState.currentState === "active") void sync(); }, 15000);
    return () => {
      network.remove();
      app.remove();
      clearInterval(timer);
      controller.current?.abort();
      controller.current = null;
    };
  }, [expired, sync]);

  return (
    <FlatList keyboardShouldPersistTaps="handled" data={missions} keyExtractor={item => item.id}
      contentContainerStyle={styles.list}
      ListHeaderComponent={<View style={styles.header}>
        <Text style={styles.profile}>{session.email}</Text>
        <Text accessibilityRole="header" style={styles.headerTitle}>Mes missions</Text>
        {!!uploads.length && <Text style={styles.profile}>{uploads.length} pièce(s) jointe(s) en attente</Text>}
        <Text accessibilityLiveRegion="polite" style={styles.profile}>{syncing ? "Synchronisation…" : message}</Text>
        {expired ? <Button label="Se reconnecter" action={renew} secondary />
          : <Button label="Synchroniser" action={() => void sync()} disabled={syncing} secondary />}
        <Button label="Se déconnecter" action={() => void logout().catch(() => setMessage("Déconnexion impossible."))} secondary />
      </View>}
      ListEmptyComponent={<Text style={styles.notice}>Aucune mission disponible sur cet appareil.</Text>}
      ListFooterComponent={detached.length ? <View style={styles.card}>
        <Text accessibilityRole="header" style={styles.cardTitle}>Comptes rendus locaux</Text>
        <Text style={styles.description}>Ces missions ne sont plus disponibles sur le serveur pour ce compte.</Text>
        {detached.map(item => <Text key={item.id} selectable style={styles.notice}>{item.report || "Compte rendu vide"}</Text>)}
      </View> : null}
      renderItem={({ item }) => <MissionCard mission={item} files={uploads.filter(row => row.intervention === item.id).map(row => row.nom)}
        attach={async camera => {
          if (await collect(db, scope, item.id, camera)) {
            await refreshUploads();
            void sync();
          }
        }} submit={async report => {
        await saveReport(db, scope, item.id, report);
        await refresh();
        void sync();
      }} />}
    />
  );
}

function TechnicianApp() {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);
  const [renewing, setRenewing] = useState(false);

  useEffect(() => {
    SecureStore.getItemAsync(sessionKey).then(value => {
      if (value) setSession(JSON.parse(value) as Session);
    }).catch(() => setSession(null)).finally(() => setReady(true));
  }, []);

  if (!ready) return <Text style={styles.notice}>Ouverture de l’espace technicien…</Text>;
  if (!session || renewing) return <Login previous={session} connected={value => {
    setSession(value);
    setRenewing(false);
  }} cancel={session ? () => setRenewing(false) : undefined} />;

  return <Dashboard key={scopeOf(session)} session={session} renew={() => setRenewing(true)} logout={async () => {
    await SecureStore.deleteItemAsync(sessionKey);
    setSession(null);
  }} />;
}

export default function App() {
  return (
    <View style={styles.screen}>
      <StorageBoundary>
        <SQLiteProvider databaseName="maintenance.db" onInit={initialize}>
          <TechnicianApp />
        </SQLiteProvider>
      </StorageBoundary>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#f2f6f7", paddingTop: Platform.OS === "ios" ? 56 : 36 },
  login: { flex: 1, padding: 24, gap: 12, justifyContent: "center" },
  list: { padding: 16, paddingBottom: 36, gap: 14 },
  header: { gap: 10, padding: 20, borderRadius: 16, backgroundColor: "#123440" },
  headerTitle: { fontSize: 32, color: "#fff", fontWeight: "700" },
  profile: { color: "#dcf5f0", fontSize: 14 },
  title: { fontSize: 32, fontWeight: "700", color: "#123440", marginBottom: 14 },
  card: { padding: 16, gap: 10, borderRadius: 14, backgroundColor: "#fff", borderWidth: 1, borderColor: "#dce7ea" },
  cardTitle: { fontSize: 21, fontWeight: "700", color: "#123440" },
  description: { color: "#425963", fontSize: 15 },
  status: { color: "#126963", fontSize: 13, fontWeight: "700" },
  label: { color: "#243d48", fontWeight: "600" },
  input: { borderWidth: 1, borderColor: "#a9bec5", borderRadius: 10, backgroundColor: "#fff", padding: 12, color: "#102a37" },
  report: { minHeight: 105, textAlignVertical: "top" },
  button: { minHeight: 46, justifyContent: "center", alignItems: "center", padding: 10, borderRadius: 10, backgroundColor: "#126963" },
  buttonText: { color: "#fff", fontWeight: "700" },
  secondary: { backgroundColor: "#e5f4f3" },
  secondaryText: { color: "#124c47" },
  disabled: { opacity: 0.55 },
  notice: { color: "#614019", backgroundColor: "#fff2dc", padding: 10, borderRadius: 8 },
});
