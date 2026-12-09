import { Branch, SemesterData } from "@lib/grades/types";

/**
 * Compute a concise human-readable diff summary between an existing template semester
 * and a proposed semester (used both for pre-save previews and `template_change` requests).
 */
export function computeTemplateSemesterDiff(
    currentSemester: SemesterData | undefined,
    proposedSemester: SemesterData,
    currentBranches?: Branch[],
    proposedBranches?: Branch[]
): string[] {
    const diffs: string[] = [];

    if (currentBranches && proposedBranches) {
        const a = [...currentBranches].sort().join(", ");
        const b = [...proposedBranches].sort().join(", ");
        if (a !== b) {
            diffs.push(`Branches : [${a || "aucune"}] → [${b || "aucune"}]`);
        }
    }

    if (!currentSemester) {
        diffs.push(`Ajout du semestre S${proposedSemester.semester} (${proposedSemester.ues.length} UE)`);
        return diffs;
    }

    const oldTotalEcts = currentSemester.ues.reduce((s, u) => s + (Number(u.ects) || 0), 0);
    const newTotalEcts = proposedSemester.ues.reduce((s, u) => s + (Number(u.ects) || 0), 0);
    if (oldTotalEcts !== newTotalEcts) {
        diffs.push(`Total ECTS : ${oldTotalEcts} → ${newTotalEcts}`);
    }

    const oldUEById = new Map(currentSemester.ues.map((u) => [u.id, u]));
    const newUEById = new Map(proposedSemester.ues.map((u) => [u.id, u]));

    for (const [id, ue] of newUEById) {
        const prev = oldUEById.get(id);
        if (!prev) {
            diffs.push(`+ UE ajoutée : ${ue.code || ue.name} (${ue.ects} ECTS)`);
            continue;
        }
        if (prev.name !== ue.name || prev.code !== ue.code) {
            diffs.push(`UE modifiée : ${prev.code} (${prev.name}) → ${ue.code} (${ue.name})`);
        }
        if (prev.ects !== ue.ects || prev.coefficient !== ue.coefficient) {
            diffs.push(
                `UE ${ue.code || ue.name} : ECTS ${prev.ects}→${ue.ects}, coef ${prev.coefficient}→${ue.coefficient}`
            );
        }

        const oldModById = new Map(prev.modules.map((m) => [m.id, m]));
        const newModById = new Map(ue.modules.map((m) => [m.id, m]));

        for (const [mId, mod] of newModById) {
            const prevMod = oldModById.get(mId);
            if (!prevMod) {
                diffs.push(`+ Module ajouté (${ue.code}) : ${mod.code || mod.name} (coef ${mod.coefficient})`);
                continue;
            }
            if (prevMod.name !== mod.name || prevMod.code !== mod.code || prevMod.coefficient !== mod.coefficient) {
                diffs.push(
                    `Module ${mod.code || mod.name} : coef ${prevMod.coefficient}→${mod.coefficient}`
                );
            }

            const oldGradeById = new Map(prevMod.grades.map((g) => [g.id, g]));
            const newGradeById = new Map(mod.grades.map((g) => [g.id, g]));

            for (const [gId, grade] of newGradeById) {
                const prevGrade = oldGradeById.get(gId);
                if (!prevGrade) {
                    diffs.push(
                        `+ Éval ajoutée (${mod.code || mod.name}) : ${grade.name} [${grade.type}] coef ${grade.coefficient}`
                    );
                } else if (
                    prevGrade.name !== grade.name ||
                    prevGrade.type !== grade.type ||
                    prevGrade.coefficient !== grade.coefficient ||
                    prevGrade.maxGrade !== grade.maxGrade
                ) {
                    diffs.push(
                        `Éval ${grade.name} (${mod.code || mod.name}) : coef ${prevGrade.coefficient}→${grade.coefficient}, /${prevGrade.maxGrade}→/${grade.maxGrade}`
                    );
                }
            }
            for (const [gId, prevGrade] of oldGradeById) {
                if (!newGradeById.has(gId)) {
                    diffs.push(`- Éval supprimée (${mod.code || mod.name}) : ${prevGrade.name}`);
                }
            }
        }

        for (const [mId, prevMod] of oldModById) {
            if (!newModById.has(mId)) {
                diffs.push(`- Module supprimé (${ue.code}) : ${prevMod.code || prevMod.name}`);
            }
        }
    }

    for (const [id, prevUE] of oldUEById) {
        if (!newUEById.has(id)) {
            diffs.push(`- UE supprimée : ${prevUE.code || prevUE.name}`);
        }
    }

    return diffs.slice(0, 30);
}
