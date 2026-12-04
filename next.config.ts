import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: { unoptimized: true },
  trailingSlash: true,
  // what WhatsApp messages carry (the PDFs in public/files, the cards in src/app/card) is fetched by Meta and never
  // indexed: the range assessment brochure shows a price and names a medicine class, which the public site must
  // never do (robots.ts disallows both paths too; no page links to them)
  async headers() {
    return ["/files/:path*", "/card/:path*"].map((source) => ({
      source,
      headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
    }));
  },
  // the patient area moved from /dashboard to /patient-dashboard; old links and bookmarks keep working
  async redirects() {
    return [
      {
        source: "/dashboard",
        destination: "/patient-dashboard",
        permanent: true,
      },
      {
        source: "/dashboard/:path*",
        destination: "/patient-dashboard/:path*",
        permanent: true,
      },
      // doctor portal v2 (17 Nov 2026 call): the doctor has Today, History and Availability, and since
      // 23 Nov 2026 Patients (their own patients and each one's chart). The other old places send their
      // links to Today; their code stays in the repo for the back office.
      ...["schedule", "notes", "messages"].flatMap((place) => [
        {
          source: `/doctor-dashboard/${place}`,
          destination: "/doctor-dashboard",
          permanent: false,
        },
        {
          source: `/doctor-dashboard/${place}/:path*`,
          destination: "/doctor-dashboard",
          permanent: false,
        },
      ]),
    ];
  },
};

export default nextConfig;
