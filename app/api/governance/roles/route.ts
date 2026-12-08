import { NextRequest, NextResponse } from "next/server";
import clientPromise from "@lib/mongodb";
import {
    getDelegateHubPromoScopes,
    getGovernanceContext,
    isPromoLeadFor,
    matchesPromoScope,
} from "@lib/governance/permissions";
import {
    assignDelegateRole,
    getAllActiveDelegateRoles,
    revokeDelegateRole,
    setDeputyPromoLeadDelegation,
} from "@lib/governance/roleService";
import { DelegateRoleType, GroupScope } from "@lib/governance/types";
import { AcademicYearTemplateDB, Cursus } from "@lib/grades/types";
import { instrumentApiRoute, noticeError } from "@lib/newrelic";

export async function GET(request: NextRequest) {
    return instrumentApiRoute("governance/roles/GET", async () => {
        try {
            const ctx = await getGovernanceContext();
            if (!ctx || !ctx.hasAnyGovernanceRole) {
                return NextResponse.json({ error: "Accès refusé" }, { status: 403 });
            }

            const { searchParams } = new URL(request.url);
            const academicYear = searchParams.get("academicYear") || undefined;
            const cursus = searchParams.get("cursus") || undefined;
            const filiere = searchParams.get("filiere") || undefined;
            const includeAllForAdmin = ctx.isAdmin && searchParams.get("scope") === "all";
            const adminHubScopes = ctx.isAdmin && !includeAllForAdmin ? getDelegateHubPromoScopes(ctx) : [];

            const client = await clientPromise;
            const db = client.db();

            let roles = await getAllActiveDelegateRoles({ academicYear, cursus, filiere });

            // Non-admins only see roles within their accessible promos/groups;
            // Admins on /delegates (without scope=all) see only their own promo like regular delegates
            if (!ctx.isAdmin) {
                roles = roles.filter(
                    (r) =>
                        isPromoLeadFor(ctx, r.scope) ||
                        ctx.groupScopes.some(
                            (g) =>
                                g.academicYear === r.scope.academicYear &&
                                g.cursus === r.scope.cursus &&
                                g.filiere === r.scope.filiere &&
                                g.groupe === r.scope.groupe
                        )
                );
            } else if (!includeAllForAdmin) {
                roles = roles.filter((r) =>
                    adminHubScopes.some((p) => matchesPromoScope(p, r.scope))
                );
            }

            // Also return available promo/group slots from templates so UI can show vacant delegate slots
            const templateQuery: Record<string, unknown> = {};
            if (academicYear) templateQuery.academicYear = academicYear;
            if (cursus) templateQuery.cursus = cursus;
            if (filiere) templateQuery.filiere = filiere;

            const templates = await db
                .collection<AcademicYearTemplateDB>("academicYearTemplates")
                .find(templateQuery, {
                    projection: { _id: 1, academicYear: 1, cursus: 1, filiere: 1, groupe: 1, name: 1 },
                })
                .sort({ academicYear: -1, cursus: 1, filiere: 1, groupe: 1 })
                .toArray();

            const groups = templates
                .filter((t) => {
                    const scope: GroupScope = {
                        academicYear: t.academicYear,
                        cursus: t.cursus,
                        filiere: t.filiere,
                        groupe: t.groupe,
                    };
                    if (ctx.isAdmin) {
                        if (includeAllForAdmin) return true;
                        return adminHubScopes.some((p) => matchesPromoScope(p, scope));
                    }
                    return (
                        isPromoLeadFor(ctx, scope) ||
                        ctx.groupScopes.some(
                            (g) =>
                                g.academicYear === scope.academicYear &&
                                g.cursus === scope.cursus &&
                                g.filiere === scope.filiere &&
                                g.groupe === scope.groupe
                        )
                    );
                })
                .map((t) => ({
                    templateId: t._id.toString(),
                    academicYear: t.academicYear,
                    cursus: t.cursus,
                    filiere: t.filiere,
                    groupe: t.groupe,
                    name: t.name,
                }));

            return NextResponse.json({ success: true, roles, groups });
        } catch (error) {
            console.error("Error in governance/roles GET:", error);
            if (error instanceof Error) noticeError(error, { route: "governance/roles/GET" });
            return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
        }
    });
}

export async function POST(request: NextRequest) {
    return instrumentApiRoute("governance/roles/POST", async () => {
        try {
            const ctx = await getGovernanceContext();
            if (!ctx || !ctx.isPromoLeadAny) {
                return NextResponse.json({ error: "Accès refusé" }, { status: 403 });
            }

            const body = await request.json();
            const { targetUserId, role, scope } = body as {
                targetUserId?: string;
                role?: DelegateRoleType;
                scope?: { academicYear?: string; cursus?: Cursus; filiere?: string; groupe?: string };
            };

            if (
                !targetUserId ||
                (role !== "group_delegate" && role !== "group_deputy") ||
                !scope?.academicYear ||
                !scope?.cursus ||
                !scope?.filiere ||
                !scope?.groupe
            ) {
                return NextResponse.json(
                    { error: "Paramètres invalides (utilisateur, rôle et périmètre groupe requis)" },
                    { status: 400 }
                );
            }

            const assigned = await assignDelegateRole({
                actor: ctx,
                targetUserId,
                role,
                scope: {
                    academicYear: scope.academicYear,
                    cursus: scope.cursus,
                    filiere: scope.filiere,
                    groupe: scope.groupe,
                },
            });

            return NextResponse.json({ success: true, role: assigned });
        } catch (error) {
            const msg = error instanceof Error ? error.message : "Erreur serveur";
            if (error instanceof Error) noticeError(error, { route: "governance/roles/POST" });
            return NextResponse.json({ error: msg }, { status: 400 });
        }
    });
}

export async function PATCH(request: NextRequest) {
    return instrumentApiRoute("governance/roles/PATCH", async () => {
        try {
            const ctx = await getGovernanceContext();
            if (!ctx || !ctx.hasAnyGovernanceRole) {
                return NextResponse.json({ error: "Accès refusé" }, { status: 403 });
            }

            const body = await request.json();
            const { deputyRoleId, hasPromoLeadDelegation } = body as {
                deputyRoleId?: string;
                hasPromoLeadDelegation?: boolean;
            };

            if (!deputyRoleId || typeof hasPromoLeadDelegation !== "boolean") {
                return NextResponse.json({ error: "Paramètres invalides" }, { status: 400 });
            }

            const updated = await setDeputyPromoLeadDelegation({
                actor: ctx,
                deputyRoleId,
                enabled: hasPromoLeadDelegation,
            });

            return NextResponse.json({ success: true, role: updated });
        } catch (error) {
            const msg = error instanceof Error ? error.message : "Erreur serveur";
            if (error instanceof Error) noticeError(error, { route: "governance/roles/PATCH" });
            return NextResponse.json({ error: msg }, { status: 400 });
        }
    });
}

export async function DELETE(request: NextRequest) {
    return instrumentApiRoute("governance/roles/DELETE", async () => {
        try {
            const ctx = await getGovernanceContext();
            if (!ctx || !ctx.isPromoLeadAny) {
                return NextResponse.json({ error: "Accès refusé" }, { status: 403 });
            }

            const { searchParams } = new URL(request.url);
            const roleId = searchParams.get("roleId");
            if (!roleId) {
                return NextResponse.json({ error: "roleId requis" }, { status: 400 });
            }

            await revokeDelegateRole({ actor: ctx, roleId });
            return NextResponse.json({ success: true });
        } catch (error) {
            const msg = error instanceof Error ? error.message : "Erreur serveur";
            if (error instanceof Error) noticeError(error, { route: "governance/roles/DELETE" });
            return NextResponse.json({ error: msg }, { status: 400 });
        }
    });
}
