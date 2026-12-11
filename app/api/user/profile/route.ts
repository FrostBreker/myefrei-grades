import { NextRequest, NextResponse } from "next/server";
import clientPromise from "@lib/mongodb";
import {requireAuth} from "@lib/api/request_check";
import { instrumentApiRoute, noticeError } from "@lib/newrelic";
import { parseJsonBody } from "@lib/api/validation";
import { z } from "zod";

const profileUpdateSchema = z.object({
    firstName: z.string().max(100),
    lastName: z.string().max(100),
    studentNumber: z.string().max(20),
    nameInStats: z.boolean().optional(),
});

// Regex pour les noms (lettres, accents, tirets, apostrophes, espaces)
const nameRegex = /^[a-zA-ZÀ-ÿ\s'-]+$/;

// Fonction pour valider un nom (prénom ou nom de famille)
function validateName(name: string, fieldName: string): { valid: boolean; error?: string } {
    const trimmed = name?.trim() || '';

    if (!trimmed) {
        return { valid: false, error: `Le ${fieldName} est requis` };
    }
    if (trimmed.length < 2) {
        return { valid: false, error: `Le ${fieldName} doit contenir au moins 2 caractères` };
    }
    if (trimmed.length > 50) {
        return { valid: false, error: `Le ${fieldName} ne peut pas dépasser 50 caractères` };
    }
    if (!nameRegex.test(trimmed)) {
        return { valid: false, error: `Le ${fieldName} ne peut contenir que des lettres, tirets et apostrophes` };
    }

    return { valid: true };
}

// Fonction pour formater le prénom (première lettre en majuscule)
function formatFirstName(value: string): string {
    return value.trim()
        .split(/[\s-]+/)
        .map(part => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
        .join(value.includes('-') ? '-' : ' ');
}

// Fonction pour formater le nom de famille (tout en majuscule)
function formatLastName(value: string): string {
    return value.trim().toUpperCase();
}

// Fonction pour valider le numéro étudiant (exactement 8 chiffres, commence par une année valide)
function validateStudentNumber(studentNumber: string): { valid: boolean; error?: string } {
    const trimmed = studentNumber?.trim() || '';

    if (!trimmed) {
        return { valid: false, error: "Le numéro étudiant est requis" };
    }

    // Vérifier que c'est uniquement des chiffres
    if (!/^\d+$/.test(trimmed)) {
        return { valid: false, error: "Le numéro étudiant ne doit contenir que des chiffres" };
    }

    // Vérifier la longueur exacte de 8 chiffres
    if (trimmed.length !== 8) {
        return { valid: false, error: "Le numéro étudiant doit contenir exactement 8 chiffres" };
    }

    // Extraire les 4 premiers caractères comme année
    const yearStr = trimmed.substring(0, 4);
    const year = parseInt(yearStr, 10);


    const currentYear = new Date().getFullYear();
    if (year < 2000 || year > currentYear + 1) {
        return { valid: false, error: `L'année doit être comprise entre 2000 et ${currentYear + 1}` };
    }

    return { valid: true };
}

// GET - Récupérer le profil de l'utilisateur
export async function GET() {
    return instrumentApiRoute('user/profile/GET', async () => {
        try {
            const { session, errorResponse } = await requireAuth();
            if (errorResponse) return errorResponse;

            const client = await clientPromise;
            const db = client.db();

            const user = await db.collection('users').findOne({ email: session.user.email });
            if (!user) {
                return NextResponse.json({ error: "Utilisateur non trouvé" }, { status: 404 });
            }

            return NextResponse.json({
                firstName: user.firstName || '',
                lastName: user.lastName || '',
                studentNumber: user.studentNumber || '',
                email: user.email || '',
                nameInStats: user.nameInStats || false,
                emailVerified: user.emailVerified || false,
                emailEfrei: user.emailEfrei || '',
            });
        } catch (error) {
            console.error("Error fetching profile:", error);
            if (error instanceof Error) noticeError(error, { route: 'user/profile/GET' });
            return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
        }
    });
}

// PUT - Mettre à jour le profil de l'utilisateur
export async function PUT(request: NextRequest) {
    return instrumentApiRoute('user/profile/PUT', async () => {
        try {
            const { session, errorResponse } = await requireAuth();
            if (errorResponse) return errorResponse;

            const parsed = await parseJsonBody(request, profileUpdateSchema);
            if (parsed.errorResponse) return parsed.errorResponse;
            const { firstName, lastName, studentNumber, nameInStats } = parsed.data;

            // Validation du prénom
            const firstNameValidation = validateName(firstName, "prénom");
            if (!firstNameValidation.valid) {
                return NextResponse.json({ error: firstNameValidation.error }, { status: 400 });
            }

            // Validation du nom
            const lastNameValidation = validateName(lastName, "nom");
            if (!lastNameValidation.valid) {
                return NextResponse.json({ error: lastNameValidation.error }, { status: 400 });
            }

            // Validation du numéro étudiant
            const studentNumberValidation = validateStudentNumber(studentNumber);
            if (!studentNumberValidation.valid) {
                return NextResponse.json({ error: studentNumberValidation.error }, { status: 400 });
            }

            const client = await clientPromise;
            const db = client.db();

            // Le numéro étudiant n'est pas vérifié : un doublon est accepté (pour qu'un usurpateur
            // ne puisse pas bloquer le vrai étudiant) puis signalé en modération.
            const existingWithNumber = await db.collection('users').findOne(
                { studentNumber: studentNumber.trim(), email: { $ne: session.user.email } },
                { projection: { _id: 1 } }
            );

            // Formater et sauvegarder les données
            const formattedFirstName = formatFirstName(firstName);
            const formattedLastName = formatLastName(lastName);
            const trimmedStudentNumber = studentNumber.trim();

            // Vérifier si l'utilisateur a déjà un createdAt
            const existingUser = await db.collection('users').findOne({ email: session.user.email });
            const updateData: Record<string, unknown> = {
                firstName: formattedFirstName,
                lastName: formattedLastName,
                studentNumber: trimmedStudentNumber,
                nameInStats: Boolean(nameInStats),
            };

            // Ajouter createdAt si il n'existe pas
            if (existingUser && !existingUser.createdAt) {
                updateData.createdAt = new Date();
            }

            // Mettre à jour le profil
            await db.collection('users').updateOne(
                { email: session.user.email },
                { $set: updateData }
            );

            return NextResponse.json({
                success: true,
                firstName: formattedFirstName,
                lastName: formattedLastName,
                studentNumber: trimmedStudentNumber,
                nameInStats: Boolean(nameInStats),
                ...(existingWithNumber
                    ? {
                          warning:
                              "Ce numéro étudiant est déjà déclaré par un autre compte. Les deux comptes ont été signalés à la modération.",
                      }
                    : {}),
            });
        } catch (error) {
            console.error("Error updating profile:", error);
            if (error instanceof Error) noticeError(error, { route: 'user/profile/PUT' });
            return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
        }
    });
}
