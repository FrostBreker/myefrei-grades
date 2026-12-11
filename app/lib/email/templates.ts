import { getAppBaseUrl } from "./types";
import { getDisplaySemesterLabel } from "@lib/grades/utils";

function escapeHtml(text: string): string {
    return text
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
}

function wrapEmailLayout(params: {
    title: string;
    previewText: string;
    bodyHtml: string;
    unsubscribeUrl: string;
    recipientEmail: string;
}): string {
    const year = new Date().getFullYear();
    const appUrl = getAppBaseUrl();

    return `<!DOCTYPE html>
<html lang="fr">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${escapeHtml(params.title)}</title>
</head>
<body style="margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif; background-color: #f3f4f6; color: #111827;">
    <div style="display: none; max-height: 0; overflow: hidden; opacity: 0;">
        ${escapeHtml(params.previewText)}
    </div>
    <div style="max-width: 560px; margin: 0 auto; padding: 24px 16px;">
        <div style="background-color: #ffffff; border-radius: 12px; padding: 28px 24px; border: 1px solid #e5e7eb; box-shadow: 0 2px 6px rgba(15, 23, 42, 0.06);">
            <div style="text-align: center; margin-bottom: 22px; padding-bottom: 16px; border-bottom: 1px solid #f3f4f6;">
                <a href="${escapeHtml(appUrl)}" style="text-decoration: none; font-size: 20px; font-weight: 700; color: #4f46e5;">
                    📚 MyEFREI Grades
                </a>
            </div>

            ${params.bodyHtml}

            <div style="margin-top: 24px; padding-top: 16px; border-top: 1px solid #f3f4f6;">
                <p style="margin: 0; font-size: 13px; color: #6b7280; line-height: 1.5;">
                    À très vite sur MyEFREI Grades 👋
                </p>
            </div>
        </div>

        <div style="text-align: center; margin-top: 16px; padding: 0 12px;">
            <p style="margin: 0 0 6px 0; font-size: 12px; color: #6b7280; line-height: 1.5;">
                Tu reçois cet email car tu es inscrit sur MyEFREI Grades (${escapeHtml(params.recipientEmail)}).
            </p>
            <p style="margin: 0 0 8px 0; font-size: 12px; color: #6b7280;">
                <a href="${escapeHtml(params.unsubscribeUrl)}" style="color: #4f46e5; text-decoration: underline;">
                    Se désabonner des emails de rappel
                </a>
            </p>
            <p style="margin: 0; font-size: 11px; color: #9ca3af;">
                © ${year} MyEFREI Grades — Projet étudiant indépendant
            </p>
        </div>
    </div>
</body>
</html>`;
}

export interface RenderedEmail {
    subject: string;
    html: string;
    text: string;
}

export interface YearTransitionEmailParams {
    firstName: string;
    recipientEmail: string;
    academicYear: string;
    previousPath: {
        cursus: string;
        filiere: string;
        groupe: string;
        academicYear: string;
    };
    suggestedNextFiliere: string | null;
    upgradeUrl: string;
    repeatOrOtherUrl: string;
    unsubscribeUrl: string;
    customMessage?: string;
}

export function renderYearTransitionEmail(params: YearTransitionEmailParams): RenderedEmail {
    const name = params.firstName || "Étudiant";
    const prevLabel = `${params.previousPath.cursus} ${params.previousPath.filiere} ${params.previousPath.groupe}`;
    const nextFiliere = params.suggestedNextFiliere;

    const subject = nextFiliere
        ? `🎓 Nouvelle année ${params.academicYear} : passe en ${nextFiliere} sur MyEFREI Grades !`
        : `🎓 Nouvelle année ${params.academicYear} : ajoute ton parcours sur MyEFREI Grades !`;

    const customBlock = params.customMessage?.trim()
        ? `<div style="background-color: #eef2ff; border-left: 4px solid #4f46e5; padding: 12px 14px; border-radius: 6px; margin: 16px 0;">
                <p style="margin: 0; font-size: 14px; color: #312e81; line-height: 1.5;">${escapeHtml(params.customMessage.trim()).replace(/\n/g, "<br>")}</p>
           </div>`
        : "";

    const primaryCtaText = nextFiliere
        ? `Passer en ${nextFiliere} (${params.academicYear})`
        : `Choisir mon parcours (${params.academicYear})`;

    const secondaryCtaText = nextFiliere
        ? `Je redouble en ${params.previousPath.filiere} ou je change de parcours`
        : `Voir tous les parcours disponibles`;

    const bodyHtml = `
        <p style="margin: 0 0 12px 0; font-size: 15px; color: #111827; line-height: 1.6;">
            Bonjour <strong>${escapeHtml(name)}</strong>,
        </p>
        <p style="margin: 0 0 12px 0; font-size: 15px; color: #374151; line-height: 1.6;">
            C'est la nouvelle année académique <strong>${escapeHtml(params.academicYear)}</strong> ! L'an dernier (${escapeHtml(params.previousPath.academicYear)}), tu étais en <strong>${escapeHtml(prevLabel)}</strong>.
        </p>
        <p style="margin: 0 0 16px 0; font-size: 15px; color: #374151; line-height: 1.6;">
            Active ton nouveau parcours en <strong>1 clic</strong> (connexion directe, sans rien perdre de ton historique ${escapeHtml(params.previousPath.filiere)}) pour suivre tes moyennes, tes classements promo et tes ECTS cette année :
        </p>
        ${customBlock}
        <div style="text-align: center; margin: 22px 0 14px 0;">
            <a href="${escapeHtml(params.upgradeUrl)}" style="display: inline-block; background-color: #4f46e5; color: #ffffff; font-weight: 600; font-size: 15px; text-decoration: none; padding: 13px 24px; border-radius: 8px;">
                ${escapeHtml(primaryCtaText)} →
            </a>
        </div>
        <div style="text-align: center; margin: 0 0 18px 0;">
            <a href="${escapeHtml(params.repeatOrOtherUrl)}" style="display: inline-block; background-color: #f3f4f6; color: #374151; font-weight: 500; font-size: 13px; text-decoration: none; padding: 10px 18px; border-radius: 8px; border: 1px solid #d1d5db;">
                ${escapeHtml(secondaryCtaText)}
            </a>
        </div>
        <div style="background-color: #f9fafb; border-radius: 8px; padding: 12px 14px; border: 1px solid #e5e7eb;">
            <p style="margin: 0; font-size: 12px; color: #6b7280; line-height: 1.5;">
                🔐 Ce bouton te connecte directement à ton compte MyEFREI Grades (lien personnel valable 7 jours).
            </p>
        </div>
    `;

    const html = wrapEmailLayout({
        title: subject,
        previewText: `Active ton parcours ${params.academicYear} en 1 clic sur MyEFREI Grades.`,
        bodyHtml,
        unsubscribeUrl: params.unsubscribeUrl,
        recipientEmail: params.recipientEmail,
    });

    const text = [
        `Bonjour ${name},`,
        "",
        `C'est la nouvelle année académique ${params.academicYear} ! L'an dernier (${params.previousPath.academicYear}), tu étais en ${prevLabel}.`,
        "",
        params.customMessage?.trim() ? `${params.customMessage.trim()}\n` : "",
        `${primaryCtaText} : ${params.upgradeUrl}`,
        `${secondaryCtaText} : ${params.repeatOrOtherUrl}`,
        "",
        "(Lien de connexion directe valable 7 jours.)",
        "",
        `Se désabonner : ${params.unsubscribeUrl}`,
    ]
        .filter((line) => line !== undefined)
        .join("\n");

    return { subject, html, text };
}

export interface MissingPathEmailParams {
    firstName: string;
    recipientEmail: string;
    academicYear: string;
    availableFilieres: { cursus: string; filiere: string; groupes: string[] }[];
    setupUrl: string;
    unsubscribeUrl: string;
    customMessage?: string;
}

export function renderMissingPathEmail(params: MissingPathEmailParams): RenderedEmail {
    const name = params.firstName || "Étudiant";
    const subject = `📚 Finalise ton parcours ${params.academicYear} sur MyEFREI Grades`;

    const customBlock = params.customMessage?.trim()
        ? `<div style="background-color: #eef2ff; border-left: 4px solid #4f46e5; padding: 12px 14px; border-radius: 6px; margin: 16px 0;">
                <p style="margin: 0; font-size: 14px; color: #312e81; line-height: 1.5;">${escapeHtml(params.customMessage.trim()).replace(/\n/g, "<br>")}</p>
           </div>`
        : "";

    const pathsListHtml =
        params.availableFilieres.length > 0
            ? `<div style="background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 14px 16px; margin: 16px 0;">
                    <p style="margin: 0 0 8px 0; font-size: 13px; font-weight: 600; color: #1e293b;">
                        Parcours disponibles pour ${escapeHtml(params.academicYear)} :
                    </p>
                    <ul style="margin: 0; padding-left: 18px; font-size: 13px; color: #475569; line-height: 1.7;">
                        ${params.availableFilieres
                            .slice(0, 12)
                            .map(
                                (item) =>
                                    `<li><strong>${escapeHtml(item.cursus)} ${escapeHtml(item.filiere)}</strong>${
                                        item.groupes.length > 0
                                            ? ` (${escapeHtml(item.groupes.join(", "))})`
                                            : ""
                                    }</li>`
                            )
                            .join("")}
                    </ul>
               </div>`
            : "";

    const bodyHtml = `
        <p style="margin: 0 0 12px 0; font-size: 15px; color: #111827; line-height: 1.6;">
            Bonjour <strong>${escapeHtml(name)}</strong>,
        </p>
        <p style="margin: 0 0 12px 0; font-size: 15px; color: #374151; line-height: 1.6;">
            Ton compte MyEFREI Grades est bien créé, mais tu n'as pas encore ajouté de <strong>parcours académique</strong> pour l'année <strong>${escapeHtml(params.academicYear)}</strong>.
        </p>
        <p style="margin: 0 0 12px 0; font-size: 15px; color: #374151; line-height: 1.6;">
            Ajoute ton parcours en quelques secondes pour calculer tes moyennes, importer tes notes depuis MyEFREI et accéder aux classements de ta promo !
        </p>
        ${customBlock}
        ${pathsListHtml}
        <div style="text-align: center; margin: 22px 0 18px 0;">
            <a href="${escapeHtml(params.setupUrl)}" style="display: inline-block; background-color: #4f46e5; color: #ffffff; font-weight: 600; font-size: 15px; text-decoration: none; padding: 13px 24px; border-radius: 8px;">
                Ajouter mon parcours (${escapeHtml(params.academicYear)}) →
            </a>
        </div>
        <div style="background-color: #f9fafb; border-radius: 8px; padding: 12px 14px; border: 1px solid #e5e7eb;">
            <p style="margin: 0; font-size: 12px; color: #6b7280; line-height: 1.5;">
                🔐 Ce bouton te connecte directement à ton compte MyEFREI Grades (lien personnel valable 7 jours).
            </p>
        </div>
    `;

    const html = wrapEmailLayout({
        title: subject,
        previewText: `Ajoute ton parcours ${params.academicYear} sur MyEFREI Grades pour suivre tes notes et classements.`,
        bodyHtml,
        unsubscribeUrl: params.unsubscribeUrl,
        recipientEmail: params.recipientEmail,
    });

    const pathsListText = params.availableFilieres
        .slice(0, 12)
        .map((item) => `- ${item.cursus} ${item.filiere} (${item.groupes.join(", ")})`)
        .join("\n");

    const text = [
        `Bonjour ${name},`,
        "",
        `Ton compte MyEFREI Grades est bien créé, mais tu n'as pas encore ajouté de parcours académique pour ${params.academicYear}.`,
        "",
        params.customMessage?.trim() ? `${params.customMessage.trim()}\n` : "",
        pathsListText ? `Parcours disponibles :\n${pathsListText}\n` : "",
        `Ajouter mon parcours : ${params.setupUrl}`,
        "",
        "(Lien de connexion directe valable 7 jours.)",
        "",
        `Se désabonner : ${params.unsubscribeUrl}`,
    ].join("\n");

    return { subject, html, text };
}

export interface SemesterReminderEmailParams {
    firstName: string;
    recipientEmail: string;
    academicYear: string;
    semester: number;
    activePath: {
        cursus: string;
        filiere: string;
        groupe: string;
    };
    gradesUrl: string;
    unsubscribeUrl: string;
    customMessage?: string;
}

export function renderSemesterReminderEmail(params: SemesterReminderEmailParams): RenderedEmail {
    const name = params.firstName || "Étudiant";
    const semLabel = getDisplaySemesterLabel(params.activePath.filiere, params.semester);
    const subject = `📊 ${semLabel} (${params.activePath.filiere}) : pense à saisir tes notes sur MyEFREI Grades !`;

    const customBlock = params.customMessage?.trim()
        ? `<div style="background-color: #eef2ff; border-left: 4px solid #4f46e5; padding: 12px 14px; border-radius: 6px; margin: 16px 0;">
                <p style="margin: 0; font-size: 14px; color: #312e81; line-height: 1.5;">${escapeHtml(params.customMessage.trim()).replace(/\n/g, "<br>")}</p>
           </div>`
        : "";

    const bodyHtml = `
        <p style="margin: 0 0 12px 0; font-size: 15px; color: #111827; line-height: 1.6;">
            Bonjour <strong>${escapeHtml(name)}</strong>,
        </p>
        <p style="margin: 0 0 12px 0; font-size: 15px; color: #374151; line-height: 1.6;">
            Tu n'as pas encore saisi tes notes pour le <strong>${escapeHtml(semLabel)}</strong> (${escapeHtml(params.activePath.cursus)} ${escapeHtml(params.activePath.filiere)} ${escapeHtml(params.activePath.groupe)} — ${escapeHtml(params.academicYear)}).
        </p>
        <p style="margin: 0 0 16px 0; font-size: 15px; color: #374151; line-height: 1.6;">
            Tu peux les importer en <strong>10 secondes</strong> par simple copier-coller depuis MyEFREI (y compris les <code>ABS</code> et <code>ABSEXC</code>) pour débloquer ta moyenne, tes statistiques et ton classement de promo !
        </p>
        ${customBlock}
        <div style="text-align: center; margin: 22px 0 18px 0;">
            <a href="${escapeHtml(params.gradesUrl)}" style="display: inline-block; background-color: #4f46e5; color: #ffffff; font-weight: 600; font-size: 15px; text-decoration: none; padding: 13px 24px; border-radius: 8px;">
                Saisir mes notes (${escapeHtml(semLabel)}) →
            </a>
        </div>
        <div style="background-color: #f9fafb; border-radius: 8px; padding: 12px 14px; border: 1px solid #e5e7eb;">
            <p style="margin: 0; font-size: 12px; color: #6b7280; line-height: 1.5;">
                🔐 Ce bouton te connecte directement à ton compte MyEFREI Grades (lien personnel valable 7 jours).
            </p>
        </div>
    `;

    const html = wrapEmailLayout({
        title: subject,
        previewText: `Importe tes notes du ${semLabel} en 10 secondes et découvre ton classement.`,
        bodyHtml,
        unsubscribeUrl: params.unsubscribeUrl,
        recipientEmail: params.recipientEmail,
    });

    const text = [
        `Bonjour ${name},`,
        "",
        `Tu n'as pas encore saisi tes notes pour le ${semLabel} (${params.activePath.cursus} ${params.activePath.filiere} ${params.activePath.groupe} — ${params.academicYear}).`,
        "",
        params.customMessage?.trim() ? `${params.customMessage.trim()}\n` : "",
        `Saisir mes notes : ${params.gradesUrl}`,
        "",
        "(Lien de connexion directe valable 7 jours.)",
        "",
        `Se désabonner : ${params.unsubscribeUrl}`,
    ].join("\n");

    return { subject, html, text };
}
