import {MobilityMajor} from "@lib/mobility/types";

export const DEFAULT_MOBILITY_MAJORS: Omit<MobilityMajor, "_id" | "updatedAt">[] = [
    {
        slug: "fisa-bdml",
        name: "Big Data et Machine Learning (BDML)",
        shortName: "BDML",
        track: "APPRENTISSAGE",
        startLevel: "I1",
        description: "Data engineering, intelligence artificielle, machine learning et architectures Big Data en alternance.",
        isOpen: true,
    },
    {
        slug: "fisa-software-engineering",
        name: "Software Engineering",
        shortName: "Software Eng.",
        track: "APPRENTISSAGE",
        startLevel: "I1",
        description: "Conception, architecture logicielle, développement full-stack, DevOps et cloud en alternance.",
        isOpen: true,
    },
    {
        slug: "fisa-cybersecurite",
        name: "Cybersécurité",
        shortName: "Cybersécurité",
        track: "APPRENTISSAGE",
        startLevel: "I1",
        description: "Sécurité des systèmes d'information, réseaux, audit, pentest et gouvernance cyber en alternance.",
        isOpen: true,
    },
];
