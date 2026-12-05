/**
 * A person's card: the image above a WhatsApp message (3 Dec 2026 call, laid out after the client's counsellor
 * card). /card/doctor/<id>/ goes on "consultation booked", /card/counsellor/<id>/ on the counsellor's introduction
 * (lib/messages.ts cardPath). A 1080 x 1350 PNG, public because Meta fetches it, never indexed (next.config.ts,
 * robots.ts), 404 for anyone not active. Every field but the name is optional: an empty one is left out (no empty
 * tiles) and the layout holds. One route for both kinds, so the drawing lives in one file.
 *
 * Drawn with ImageResponse (Satori: flexbox and inline styles only, no CSS variables), so the brand tokens are
 * repeated here by value. Jost (the brand face) is read from public/fonts, so a card never waits on a font service.
 * A photo that cannot be loaded leaves the initials showing underneath. docs/backend/whatsapp.md.
 */

import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import type { ReactNode } from "react";
import {
  LOGO_BODY_PATH,
  LOGO_DOT_PATH,
  LOGO_H,
  LOGO_PLUS_PATH,
  LOGO_VIEWBOX,
  LOGO_W,
} from "@/components/ui/wordmarkPaths";
import { getPersonCard } from "@/services/cardService";
import type { PersonCard } from "@/types/card";

// globals.css: --ink, --paper, --ink-2, --ink-3, --signal (light green, on ink only); the mist of the client's card
const INK = "#111111";
const PAPER = "#ffffff";
const INK_2 = "#474845";
const GREY = "#63655f";
const SIGNAL = "#c3ecb2";
const MIST = "#dfe5e1";
const RULE = "#c9d1cc";
// the plus as the client's card draws it, in green (never red: India's Geneva Conventions Act). CLAUDE.md keeps the
// wordmark ink only, so this is the one line to change if that rule wins: set it to INK.
const PLUS = "#2e8549";

// literal paths, so the build traces the files into the function
const FONTS = Promise.all([
  readFile(join(process.cwd(), "public/fonts/Jost-Regular.ttf")),
  readFile(join(process.cwd(), "public/fonts/Jost-Medium.ttf")),
  readFile(join(process.cwd(), "public/fonts/Jost-Bold.ttf")),
]);

const PHOTO = 200;

/** "Sahista Nair" -> "sahista nair." (the card's voice: lowercase, ending in a full stop) */
const spoken = (name: string) =>
  `${name.toLowerCase().replace(/[.\s]+$/, "")}.`;
const initials = (name: string) =>
  name
    .replace(/^dr\.?\s+/i, "")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0])
    .join("")
    .toUpperCase();

function Wordmark({ height }: { height: number }) {
  return (
    <svg
      width={(height * LOGO_W) / LOGO_H}
      height={height}
      viewBox={LOGO_VIEWBOX}
    >
      <path d={LOGO_BODY_PATH} fill={INK} />
      <path d={LOGO_DOT_PATH} fill={INK} />
      <path d={LOGO_PLUS_PATH} fill={PLUS} />
    </svg>
  );
}

function Photo({ name, src }: { name: string; src: string | null }) {
  return (
    <div
      style={{
        display: "flex",
        position: "relative",
        flexShrink: 0,
        width: PHOTO,
        height: PHOTO,
        borderRadius: PHOTO / 2,
        overflow: "hidden",
        background: MIST,
        alignItems: "center",
        justifyContent: "center",
        fontSize: 72,
        fontWeight: 500,
      }}
    >
      {initials(name)}
      {src && (
        // eslint-disable-next-line @next/next/no-img-element -- ImageResponse draws <img>, not next/image
        <img
          src={src}
          width={PHOTO}
          height={PHOTO}
          alt=""
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            width: PHOTO,
            height: PHOTO,
            objectFit: "cover",
          }}
        />
      )}
    </div>
  );
}

function Section({
  label,
  children,
  flex,
}: {
  label: string;
  children: ReactNode;
  flex?: number;
}) {
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        marginTop: 40,
        ...(flex ? { flex } : {}),
      }}
    >
      <div style={{ fontSize: 24, fontWeight: 500, color: GREY }}>{label}</div>
      <div style={{ display: "flex", marginTop: 12 }}>{children}</div>
    </div>
  );
}

const paragraph = (lines: number) =>
  ({
    display: "block",
    lineClamp: lines,
    fontSize: 28,
    lineHeight: 1.4,
    color: INK_2,
  }) as const;

function Card({ card, photo }: { card: PersonCard; photo: string | null }) {
  const role = card.kind === "doctor" ? "doctor" : "counsellor";
  const stats = [
    card.experience && { value: card.experience, label: "years of experience" },
    card.patients && {
      value: card.patients,
      label: card.kind === "doctor" ? "patients treated" : "patients served",
    },
  ].filter((s): s is { value: string; label: string } => !!s);
  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        padding: "72px 72px 64px",
        background: MIST,
        color: INK,
        fontFamily: "Jost",
      }}
    >
      <div
        style={{
          display: "flex",
          flexShrink: 0,
          justifyContent: "space-between",
          alignItems: "center",
        }}
      >
        <Wordmark height={54} />
        <div
          style={{
            display: "flex",
            alignItems: "center",
            height: 60,
            padding: "0 30px",
            borderRadius: 30,
            background: INK,
            color: PAPER,
            fontSize: 26,
            fontWeight: 500,
          }}
        >
          <span style={{ color: SIGNAL, marginRight: 16 }}>01</span>
          {`meet your ${role}`}
        </div>
      </div>

      {/* the card fills the space between the header and the footer and never pushes the footer off: a full one runs
          top to bottom, a sparse one sits centred in it (auto margins, which drop to 0 when it is full) */}
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          flexGrow: 1,
          flexShrink: 1,
          minHeight: 0,
          marginTop: 56,
          padding: 56,
          borderRadius: 40,
          overflow: "hidden",
          background: PAPER,
        }}
      >
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            flexShrink: 0,
            margin: "auto 0",
          }}
        >
          <div style={{ display: "flex", alignItems: "center" }}>
            <Photo name={card.name} src={photo} />
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                flex: 1,
                marginLeft: 44,
              }}
            >
              {/* a long name steps down a size, so it takes two lines rather than three */}
              <div
                style={{
                  fontSize: card.name.length > 18 ? 54 : 68,
                  fontWeight: 700,
                  letterSpacing: -2,
                  lineHeight: 1.1,
                }}
              >
                {spoken(card.name)}
              </div>
              <div style={{ fontSize: 34, color: GREY, marginTop: 10 }}>
                {`${role}.`}
              </div>
              {card.line && (
                <div
                  style={{ ...paragraph(2), marginTop: 12, lineHeight: 1.3 }}
                >
                  {card.line}
                </div>
              )}
            </div>
          </div>

          {stats.length > 0 && (
            <div style={{ display: "flex", marginTop: 52 }}>
              {stats.map((s, i) => (
                <div
                  key={s.label}
                  // half the card each (824 px inside it), so a lone tile still reads as a tile
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    width: 400,
                    marginLeft: i ? 24 : 0,
                    padding: "26px 34px",
                    borderRadius: 28,
                    background: MIST,
                  }}
                >
                  <div
                    style={{
                      fontSize: 60,
                      fontWeight: 700,
                      letterSpacing: -1.5,
                      lineHeight: 1,
                    }}
                  >
                    {s.value}
                  </div>
                  <div style={{ fontSize: 26, color: GREY, marginTop: 10 }}>
                    {s.label}
                  </div>
                </div>
              ))}
            </div>
          )}

          {card.about && (
            <Section label="about">
              <div style={paragraph(4)}>{card.about}</div>
            </Section>
          )}
          {card.helpsWith.length > 0 && (
            <Section label="helps with">
              <div style={{ display: "flex", flexWrap: "wrap" }}>
                {card.helpsWith.slice(0, 6).map((tag) => (
                  <div
                    key={tag}
                    style={{
                      display: "flex",
                      margin: "0 12px 12px 0",
                      padding: "8px 24px",
                      border: `2px solid ${RULE}`,
                      borderRadius: 28,
                      fontSize: 26,
                    }}
                  >
                    {tag}
                  </div>
                ))}
              </div>
            </Section>
          )}
          {/* a doctor's registration and languages share one row */}
          {(card.registration || card.languages.length > 0) && (
            <div style={{ display: "flex", columnGap: 32 }}>
              {card.registration && (
                <Section label="registration" flex={3}>
                  <div style={paragraph(2)}>{card.registration}</div>
                </Section>
              )}
              {card.languages.length > 0 && (
                <Section label="languages" flex={2}>
                  <div style={paragraph(2)}>{card.languages.join(", ")}</div>
                </Section>
              )}
            </div>
          )}
        </div>
      </div>

      <div
        style={{
          display: "flex",
          flexShrink: 0,
          justifyContent: "space-between",
          alignItems: "flex-end",
          marginTop: 44,
        }}
      >
        <div style={{ fontSize: 36, fontWeight: 700, letterSpacing: -1 }}>
          get in range now.
        </div>
        <div style={{ fontSize: 30, color: GREY }}>inrangemed.com</div>
      </div>
    </div>
  );
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ kind: string; id: string }> },
) {
  const { kind, id } = await params;
  const card =
    (kind === "doctor" || kind === "counsellor") && /^\d{1,9}$/.test(id)
      ? await getPersonCard(kind, id)
      : null;
  if (!card) return new Response("Not found", { status: 404 });
  // a photo from our own staff-photos bucket, or a path on this site; anything else draws the initials (this
  // server fetches the address, so it never follows one that an admin typed to somewhere else)
  const photo =
    card.photoUrl &&
    /^(https:\/\/[a-z0-9]+\.supabase\.co\/storage\/v1\/object\/public\/staff-photos\/|\/(?!\/))/.test(
      card.photoUrl,
    )
      ? new URL(card.photoUrl, request.url).toString()
      : null;
  const [regular, medium, bold] = await FONTS;
  return new ImageResponse(<Card card={card} photo={photo} />, {
    width: 1080,
    height: 1350,
    fonts: [
      { name: "Jost", data: regular, weight: 400, style: "normal" },
      { name: "Jost", data: medium, weight: 500, style: "normal" },
      { name: "Jost", data: bold, weight: 700, style: "normal" },
    ],
    // Meta keeps a link's image for 10 minutes; a changed photo or title shows on the next card after that
    headers: { "Cache-Control": "public, max-age=600, s-maxage=600" },
  });
}
