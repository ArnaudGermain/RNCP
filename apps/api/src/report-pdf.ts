import PDFDocument from "pdfkit";
import sharp from "sharp";
import { Prisma } from "@prisma/client";

export const reportData = {
  equipement: { include: { client: { include: { entreprise: true } } } },
  technicien: true,
  piecesJointes: {
    where: { disponible: true, typeMime: { startsWith: "image/" } },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  },
} satisfies Prisma.InterventionInclude;

type Mission = Prisma.InterventionGetPayload<{ include: typeof reportData }>;

export async function renderReport(job: Mission, load: (id: string) => Promise<Uint8Array>) {
  const doc = new PDFDocument({
    size: "A4", margins: { top: 80, left: 48, right: 48, bottom: 68 },
    autoFirstPage: false, info: { Title: "Rapport d’intervention", Author: job.equipement.client.entreprise.nom },
  });
  const chunks: Buffer[] = [];
  const complete = new Promise<Buffer>((resolve, reject) => {
    doc.on("data", chunk => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });
  doc.registerFont("regular", require.resolve("@fontsource/noto-sans/files/noto-sans-latin-400-normal.woff"));
  doc.registerFont("bold", require.resolve("@fontsource/noto-sans/files/noto-sans-latin-700-normal.woff"));
  let page = 0;
  doc.on("pageAdded", () => {
    const fontSize = 11;
    const bottom = doc.page.margins.bottom;
    doc.page.margins.bottom = 0;
    doc.rect(0, 0, 596, 54).fill("#123440");
    doc.font("bold").fontSize(11).fillColor("white").text("RAPPORT D’INTERVENTION", 48, 19, { lineBreak: false });
    doc.font("regular").fontSize(9).fillColor("#506870").text(job.id, 48, 795, { lineBreak: false });
    doc.text("Page " + ++page, 490, 795, { lineBreak: false });
    doc.page.margins.bottom = bottom;
    doc.fontSize(fontSize).fillColor("#123440");
    doc.x = 48;
    doc.y = 80;
  });
  doc.addPage();
  doc.font("bold").fontSize(23).text(job.titre).moveDown(0.5);
  const { client } = job.equipement;
  const date = job.termineeLe ?? job.planifieePour;
  const rows = [
    ["Entreprise", client.entreprise.nom], ["Client", client.nom],
    ["Équipement", job.equipement.nom], ["Type", job.type === "PREVENTIVE" ? "Préventive" : "Corrective"],
    ["Technicien", job.technicien ? job.technicien.prenom + " " + job.technicien.nom : "Non renseigné"],
    [job.termineeLe ? "Fin d’intervention" : "Date prévue", date ? date.toLocaleString("fr-FR", { timeZone: "Europe/Paris" }) : "Non renseignée"],
  ];
  for (const [label, value] of rows) {
    doc.font("regular").fontSize(11).text(label + " · " + value).moveDown(0.3);
  }
  if (doc.y > 690) doc.addPage();
  doc.moveDown().font("bold").fontSize(16).fillColor("#126963").text("Compte rendu").moveDown(0.4);
  doc.fillColor("#123440").font("regular").fontSize(11).text(job.compteRendu || "Aucun compte rendu saisi.", { lineGap: 3 });

  for (const [index, photo] of job.piecesJointes.entries()) {
    if (index % 2 === 0) doc.addPage();
    const top = 80 + (index % 2) * 344;
    doc.font("bold").fontSize(11).fillColor("#126963").text("Photo " + (index + 1) + " · " + photo.nom, 48, top,
      { width: 498, height: 34, ellipsis: true });
    const bytes = await load(photo.id);
    const image = await sharp(bytes, { limitInputPixels: 64000000 }).rotate()
      .resize(1500, 1000, { fit: "inside", withoutEnlargement: true }).flatten({ background: "white" })
      .jpeg({ quality: 84 }).toBuffer();
    doc.image(image, 48, top + 36, { fit: [498, 280], align: "center", valign: "center" });
  }
  doc.end();
  return complete;
}
