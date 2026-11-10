/**
 * One-off: add Meghry Tchangoulian's page to the live deck and drop her avatar
 * onto the title slide. Idempotent — safe to re-run; it skips what already
 * exists and never rebuilds/overwrites existing slides.
 *
 *   npx tsx scripts/add-meghry.ts            # apply
 *   npx tsx scripts/add-meghry.ts --dry-run  # only report what it would do
 */
import { readFileSync } from "fs";

// load DATABASE_URL from .env.local before Prisma reads the env
for (const line of readFileSync(".env.local", "utf8").split("\n")) {
  const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
}

import { PrismaClient } from "@prisma/client";
import { buildPersonSlides, genId } from "../src/lib/templates";
import { getMember } from "../src/lib/team";

const KEY = "meghry";
const SLOT = { x: 1108, y: 34, w: 132 }; // 9th title-slide avatar slot
const DRY = process.argv.includes("--dry-run");

const prisma = new PrismaClient();

async function main() {
  const member = getMember(KEY);
  if (!member) throw new Error(`"${KEY}" is not in the roster`);
  if (DRY) console.log("(dry run — nothing will be written)");

  const pres = await prisma.presentation.findFirst({
    orderBy: { createdAt: "asc" },
    include: { slides: { orderBy: { order: "asc" } } },
  });
  if (!pres) throw new Error("no presentation found");

  // 1) person page(s) — only if she doesn't have one yet
  const already = pres.slides.some(
    (s) => s.type === "PERSON" && s.personKey === KEY,
  );
  if (already) {
    console.log("• page: already exists, skipping");
  } else {
    const docs = buildPersonSlides(member, {
      eyebrow: "Our Newest Team Member 👋",
      bullets: [
        "Just joined the team as our Data Engineer",
        "Getting to know our data, pipelines and tooling",
        "First real updates coming next week — stay tuned",
      ],
    });
    // keep person pages grouped before the summary / thank-you block
    const boundary =
      pres.slides.find((s) => s.type === "SUMMARY") ??
      pres.slides.find((s) => s.type === "THANKYOU");
    const at = boundary ? boundary.order : pres.slides.length;
    if (!DRY) {
      await prisma.slide.updateMany({
        where: { presentationId: pres.id, order: { gte: at } },
        data: { order: { increment: docs.length } },
      });
      for (let i = 0; i < docs.length; i++) {
        await prisma.slide.create({
          data: {
            presentationId: pres.id,
            order: at + i,
            type: "PERSON",
            personKey: KEY,
            document: docs[i] as object,
          },
        });
      }
    }
    console.log(`• page: ${DRY ? "would add" : "added"} ${docs.length} slide(s) at position ${at + 1}`);
  }

  // 2) title-slide avatar — append only if not already there
  const title = pres.slides.find((s) => s.type === "TITLE");
  if (!title) {
    console.log("• title avatar: no title slide, skipping");
  } else {
    const doc = title.document as {
      elements: { type: string; url?: string }[];
    };
    const has = doc.elements.some(
      (e) => e.type === "image" && e.url === member.avatar,
    );
    if (has) {
      console.log("• title avatar: already present, skipping");
    } else {
      doc.elements.push({
        id: genId(),
        type: "image",
        url: member.avatar,
        x: SLOT.x,
        y: SLOT.y,
        w: SLOT.w,
        h: SLOT.w,
        circle: true,
        shadow: true,
        fit: "cover",
        anim: "pop",
        z: 4,
      } as never);
      if (!DRY) {
        await prisma.slide.update({
          where: { id: title.id },
          data: { document: doc as object },
        });
      }
      console.log(`• title avatar: ${DRY ? "would add" : "added"}`);
    }
  }

  console.log("done ✅");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
