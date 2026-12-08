import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
    return {
        name: "MyEFREI Grades",
        short_name: "EFREI Grades",
        description: "Suis tes notes EFREI, simule tes moyennes et compare ton classement simplement.",
        start_url: "/",
        display: "standalone",
        background_color: "#09090b",
        theme_color: "#4f46e5",
        orientation: "portrait-primary",
        icons: [
            {
                src: "/icon.svg",
                sizes: "any",
                type: "image/svg+xml",
                purpose: "any",
            },
        ],
    };
}
