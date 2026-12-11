import clientPromise from "../mongodb";
import {Db, ObjectId} from "mongodb";
import {
    AcademicProfileDB,
    AcademicProfile,
    AcademicPath,
    Cursus,
    Filiere,
    Groupe,
    AcademicYearTemplateDB,
    UserSemesterDB,
    Branch,
    ManualOfficialRanking,
    Module,
    GradeEntry
} from "./types";
import {
    calculateECTSObtained,
    calculateSemesterAverage,
    getCurrentAcademicYear,
    normalizeUEsWithSubGrades
} from "./utils";

const PROFILE_COLLECTION = "academicProfiles";
const YEAR_TEMPLATE_COLLECTION = "academicYearTemplates";
const SEMESTER_COLLECTION = "userSemesters";

/**
 * Normalize strings for resilient matching across templates (case/accent/whitespace insensitive)
 */
function normalizeKey(value: string | undefined | null): string {
    return (value || "")
        .trim()
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/\s+/g, " ");
}

/**
 * Resolve entry year from explicit parameter or student's 8-digit studentNumber (e.g. 2024xxxx -> "2024")
 */
async function resolveEntryYear(
    db: Db,
    userId: string,
    entryYearParam?: string
): Promise<string> {
    const currentYear = new Date().getFullYear();

    if (entryYearParam && /^\d{4}$/.test(entryYearParam.trim())) {
        const parsed = parseInt(entryYearParam.trim(), 10);
        if (parsed >= 2000 && parsed <= currentYear + 1) {
            return parsed.toString();
        }
    }

    const user = await db.collection("users").findOne(
        {_id: new ObjectId(userId)},
        {projection: {studentNumber: 1}}
    );

    if (typeof user?.studentNumber === "string") {
        const trimmed = user.studentNumber.trim();
        if (/^\d{8}$/.test(trimmed)) {
            const parsed = parseInt(trimmed.slice(0, 4), 10);
            if (parsed >= 2000 && parsed <= currentYear + 1) {
                return parsed.toString();
            }
        }
    }

    return currentYear.toString();
}

/**
 * Find matching year template by exact structural fields, falling back to generated code
 */
async function findYearTemplate(
    db: Db,
    cursus: Cursus,
    filiere: Filiere,
    groupe: Groupe,
    academicYear: string
): Promise<AcademicYearTemplateDB | null> {
    const col = db.collection<AcademicYearTemplateDB>(YEAR_TEMPLATE_COLLECTION);
    const byFields = await col.findOne({cursus, filiere, groupe, academicYear});
    if (byFields) return byFields;

    const code = `${cursus}_${filiere}_${groupe}_${academicYear}`.toUpperCase();
    return col.findOne({code});
}

/**
 * Create user semesters from a year template for a specific path
 */
async function createUserSemestersFromTemplate(
    userId: string,
    userEmail: string,
    cursus: Cursus,
    filiere: Filiere,
    groupe: Groupe,
    branch: Branch,
    academicYear: string
): Promise<void> {
    const client = await clientPromise;
    const db = client.db();

    // Find matching year template
    const template = await findYearTemplate(db, cursus, filiere, groupe, academicYear);

    if (!template || template.semesters.length === 0) {
        // No template found or no semesters defined - user will add semesters manually later
        return;
    }

    // Check if user already has semesters for this combination
    const existingSemesters = await db.collection<UserSemesterDB>(SEMESTER_COLLECTION)
        .find({
            userId: new ObjectId(userId),
            cursus,
            filiere,
            groupe,
            academicYear
        })
        .toArray();

    const existingSemesterNumbers = existingSemesters.map(s => s.semester);

    // Create user semesters for each semester in the template that doesn't exist yet
    const semestersToCreate: Omit<UserSemesterDB, '_id'>[] = [];

    if (!branch) {
        branch = "";
    }

    for (const semesterData of template.semesters) {
        // Skip if user already has this semester
        if (existingSemesterNumbers.includes(semesterData.semester)) {
            continue;
        }

        semestersToCreate.push({
            userId: new ObjectId(userId),
            userEmail,
            templateId: template._id,
            templateVersion: template.version,
            name: semesterData.name,
            code: `${template.code}_S${semesterData.semester}`,
            cursus,
            filiere,
            groupe,
            branch,
            semester: semesterData.semester,
            academicYear,
            ues: semesterData.ues.map(ue => ({
                ...ue,
                modules: ue.modules.map(module => ({
                    ...module,
                    grades: module.grades.map(grade => ({
                        ...grade,
                        grade: null // Initialize with no grade
                    })),
                    average: null
                })),
                average: null
            })),
            totalECTS: semesterData.totalECTS,
            average: null,
            ectsObtained: null,
            locked: false,
            createdAt: new Date(),
            updatedAt: new Date()
        });
    }

    if (semestersToCreate.length > 0) {
        await db.collection<Omit<UserSemesterDB, '_id'>>(SEMESTER_COLLECTION)
            .insertMany(semestersToCreate);
    }
}

/**
 * Get user's academic profile
 */
export async function getAcademicProfile(userId: string): Promise<AcademicProfile | null> {
    const client = await clientPromise;
    const db = client.db();

    const profile = await db.collection<AcademicProfileDB>(PROFILE_COLLECTION)
        .findOne({userId: new ObjectId(userId)});

    if (!profile) return null;

    return {
        ...profile,
        _id: profile._id.toString(),
        userId: profile.userId.toString()
    };
}

/**
 * Create academic profile with first path
 */
export async function createAcademicProfile(
    userId: string,
    userEmail: string,
    cursus: Cursus,
    filiere: Filiere,
    groupe: Groupe,
    branch: Branch,
    academicYearParam?: string,
    entryYearParam?: string
): Promise<AcademicProfile> {
    const client = await clientPromise;
    const db = client.db();

    const academicYear = academicYearParam || getCurrentAcademicYear();
    const entryYear = await resolveEntryYear(db, userId, entryYearParam);

    // Create first academic path
    const firstPath: AcademicPath = {
        id: `PATH_${Date.now()}`,
        cursus,
        filiere,
        groupe,
        ...(branch ? {branch} : {}),
        academicYear,
        isActive: true,
        createdAt: new Date()
    };

    const newProfile: Omit<AcademicProfileDB, '_id'> = {
        userId: new ObjectId(userId),
        userEmail,
        paths: [firstPath],
        entryYear,
        createdAt: new Date(),
        updatedAt: new Date()
    };

    const result = await db.collection<Omit<AcademicProfileDB, '_id'>>(PROFILE_COLLECTION)
        .insertOne(newProfile);

    // Create user semesters from matching year template
    await createUserSemestersFromTemplate(userId, userEmail, cursus, filiere, groupe, branch, academicYear);

    return {
        ...newProfile,
        _id: result.insertedId.toString(),
        userId: userId
    };
}

/**
 * Add a new academic path to user's profile
 */
export async function addAcademicPath(
    userId: string,
    cursus: Cursus,
    filiere: Filiere,
    groupe: Groupe,
    branch: Branch,
    academicYear?: string,
    setAsActive?: boolean,
    userEmail?: string
): Promise<AcademicProfile | null> {
    const client = await clientPromise;
    const db = client.db();

    const pathAcademicYear = academicYear || getCurrentAcademicYear();

    const newPath: AcademicPath = {
        id: `PATH_${Date.now()}`,
        cursus,
        filiere,
        groupe,
        ...(branch ? {branch} : {}),
        academicYear: pathAcademicYear,
        isActive: setAsActive || false,
        createdAt: new Date()
    };

    // If setting as active, first deactivate all other paths
    if (setAsActive) {
        // Step 1: Deactivate all existing paths
        await db.collection<AcademicProfileDB>(PROFILE_COLLECTION)
            .updateOne(
                {userId: new ObjectId(userId)},
                {$set: {"paths.$[].isActive": false}}
            );

        // Step 2: Add the new path with isActive = true
        newPath.isActive = true;
    }

    // Add the new path
    const result = await db.collection<AcademicProfileDB>(PROFILE_COLLECTION)
        .findOneAndUpdate(
            {userId: new ObjectId(userId)},
            {
                $push: {paths: newPath},
                $set: {updatedAt: new Date()}
            },
            {returnDocument: 'after'}
        );

    if (!result.value) return null;

    // Create user semesters from matching year template
    const email = userEmail || result.value.userEmail;
    await createUserSemestersFromTemplate(userId, email, cursus, filiere, groupe, branch, pathAcademicYear);

    return {
        ...result.value,
        _id: result.value._id.toString(),
        userId: result.value.userId.toString()
    };
}

/**
 * Update ONLY the Classe (branch) on an existing academic path and all its userSemesters
 */
export async function updatePathBranch(
    userId: string,
    pathId: string,
    branch: Branch
): Promise<AcademicProfile | null> {
    const client = await clientPromise;
    const db = client.db();

    const profile = await db.collection<AcademicProfileDB>(PROFILE_COLLECTION)
        .findOne({userId: new ObjectId(userId)});

    if (!profile) return null;

    const targetPath = profile.paths.find(p => p.id === pathId);
    if (!targetPath) return null;

    const normalizedBranch = (branch || "").trim();

    const updatedPaths = profile.paths.map(p => {
        if (p.id !== pathId) return p;
        if (!normalizedBranch) {
            // eslint-disable-next-line @typescript-eslint/no-unused-vars
            const {branch: _, ...rest} = p;
            return rest;
        }
        return {
            ...p,
            branch: normalizedBranch
        };
    });

    const result = await db.collection<AcademicProfileDB>(PROFILE_COLLECTION)
        .findOneAndUpdate(
            {userId: new ObjectId(userId)},
            {
                $set: {
                    paths: updatedPaths,
                    updatedAt: new Date()
                }
            },
            {returnDocument: 'after'}
        );

    if (!result.value) return null;

    // Also update branch on all associated userSemesters
    await db.collection<UserSemesterDB>(SEMESTER_COLLECTION).updateMany(
        {
            userId: new ObjectId(userId),
            cursus: targetPath.cursus,
            filiere: targetPath.filiere,
            groupe: targetPath.groupe,
            academicYear: targetPath.academicYear
        },
        {
            $set: {
                branch: normalizedBranch,
                updatedAt: new Date()
            }
        }
    );

    return {
        ...result.value,
        _id: result.value._id.toString(),
        userId: result.value.userId.toString()
    };
}

export interface ReplaceAcademicPathResult {
    profile: AcademicProfile;
    preservedGradesCount: number;
}

function hasEnteredGrade(g: GradeEntry): boolean {
    if (g.status === "ABS" || g.status === "ABSEXC") return true;
    if (g.grade !== null && !Number.isNaN(g.grade)) return true;
    if (g.subGrades && g.subGrades.some(sg => sg.status === "ABS" || sg.status === "ABSEXC" || (sg.grade !== null && !Number.isNaN(sg.grade)))) {
        return true;
    }
    return false;
}

/**
 * Atomically replace an existing academic path with a new cursus/filiere/groupe/branch/academicYear.
 * When preserveCommonGrades is true, copies entered grades (and subGrades) onto matching
 * modules (by module.code) and evaluations (by type + normalized name, or same index/type).
 */
export async function replaceAcademicPath(
    userId: string,
    userEmail: string,
    pathId: string,
    newCursus: Cursus,
    newFiliere: Filiere,
    newGroupe: Groupe,
    newBranch: Branch,
    newAcademicYear: string,
    preserveCommonGrades: boolean = true
): Promise<ReplaceAcademicPathResult | null> {
    const client = await clientPromise;
    const db = client.db();

    const profile = await db.collection<AcademicProfileDB>(PROFILE_COLLECTION)
        .findOne({userId: new ObjectId(userId)});

    if (!profile) return null;

    const oldPath = profile.paths.find(p => p.id === pathId);
    if (!oldPath) return null;

    // Ensure no other path already uses the target academic year
    if (profile.paths.some(p => p.id !== pathId && p.academicYear === newAcademicYear)) {
        throw new Error("CONFLICT_YEAR");
    }

    const normalizedBranch = (newBranch || "").trim();

    // Load old semesters before deleting them
    const oldSemesters = await db.collection<UserSemesterDB>(SEMESTER_COLLECTION)
        .find({
            userId: new ObjectId(userId),
            cursus: oldPath.cursus,
            filiere: oldPath.filiere,
            groupe: oldPath.groupe,
            academicYear: oldPath.academicYear
        })
        .toArray();

    // Index old modules by semester and globally by module code (or normalized name fallback)
    const oldModulesBySemester = new Map<number, Map<string, Module>>();
    const allOldModulesByCode = new Map<string, Module>();

    for (const oldSem of oldSemesters) {
        const semMap = new Map<string, Module>();
        for (const ue of oldSem.ues) {
            for (const mod of ue.modules) {
                const codeKey = normalizeKey(mod.code);
                if (codeKey) {
                    semMap.set(codeKey, mod);
                    if (!allOldModulesByCode.has(codeKey)) {
                        allOldModulesByCode.set(codeKey, mod);
                    }
                }
            }
        }
        oldModulesBySemester.set(oldSem.semester, semMap);
    }

    // Find new template
    const newTemplate = await findYearTemplate(db, newCursus, newFiliere, newGroupe, newAcademicYear);
    let preservedGradesCount = 0;

    const newSemestersToInsert: Omit<UserSemesterDB, '_id'>[] = [];

    if (newTemplate && newTemplate.semesters.length > 0) {
        for (const semesterData of newTemplate.semesters) {
            const semModuleMap = oldModulesBySemester.get(semesterData.semester);

            const rawUEs = semesterData.ues.map(ue => ({
                ...ue,
                modules: ue.modules.map(mod => {
                    const codeKey = normalizeKey(mod.code);
                    const oldMod = preserveCommonGrades && codeKey
                        ? (semModuleMap?.get(codeKey) ?? allOldModulesByCode.get(codeKey))
                        : undefined;

                    const usedOldIndices = new Set<number>();

                    const migratedGrades = mod.grades.map((grade, idx) => {
                        if (!oldMod) {
                            return {
                                ...grade,
                                grade: null
                            };
                        }

                        const targetNameKey = normalizeKey(grade.name);

                        // Priority 1: exact type + normalized name
                        let matchIdx = oldMod.grades.findIndex(
                            (og, i) =>
                                !usedOldIndices.has(i) &&
                                og.type === grade.type &&
                                normalizeKey(og.name) === targetNameKey
                        );

                        // Priority 2: same type + same index
                        if (matchIdx === -1) {
                            const sameIdxGrade = oldMod.grades[idx];
                            if (
                                sameIdxGrade &&
                                !usedOldIndices.has(idx) &&
                                sameIdxGrade.type === grade.type
                            ) {
                                matchIdx = idx;
                            }
                        }

                        // Priority 3: first unused evaluation with same type
                        if (matchIdx === -1) {
                            matchIdx = oldMod.grades.findIndex(
                                (og, i) => !usedOldIndices.has(i) && og.type === grade.type
                            );
                        }

                        if (matchIdx !== -1) {
                            usedOldIndices.add(matchIdx);
                            const matchedOld = oldMod.grades[matchIdx];
                            if (hasEnteredGrade(matchedOld)) {
                                preservedGradesCount += 1;
                                return {
                                    ...grade,
                                    grade: matchedOld.grade,
                                    ...(matchedOld.status ? { status: matchedOld.status } : {}),
                                    ...(matchedOld.subGrades && matchedOld.subGrades.length > 0
                                        ? {
                                            subGrades: matchedOld.subGrades.map(sg => ({...sg}))
                                        }
                                        : {})
                                };
                            }
                        }

                        return {
                            ...grade,
                            grade: null
                        };
                    });

                    return {
                        ...mod,
                        grades: migratedGrades,
                        average: null
                    };
                }),
                average: null
            }));

            const normalizedUEs = normalizeUEsWithSubGrades(rawUEs);
            const {average} = calculateSemesterAverage(normalizedUEs);
            const ectsObtained = average !== null ? calculateECTSObtained(normalizedUEs) : null;

            newSemestersToInsert.push({
                userId: new ObjectId(userId),
                userEmail,
                templateId: newTemplate._id,
                templateVersion: newTemplate.version,
                name: semesterData.name,
                code: `${newTemplate.code}_S${semesterData.semester}`,
                cursus: newCursus,
                filiere: newFiliere,
                groupe: newGroupe,
                branch: normalizedBranch,
                semester: semesterData.semester,
                academicYear: newAcademicYear,
                ues: normalizedUEs,
                totalECTS: semesterData.totalECTS,
                average,
                ectsObtained,
                locked: false,
                createdAt: new Date(),
                updatedAt: new Date()
            });
        }
    }

    // Delete old semesters for the replaced path
    await db.collection<UserSemesterDB>(SEMESTER_COLLECTION).deleteMany({
        userId: new ObjectId(userId),
        cursus: oldPath.cursus,
        filiere: oldPath.filiere,
        groupe: oldPath.groupe,
        academicYear: oldPath.academicYear
    });

    // Insert new semesters
    if (newSemestersToInsert.length > 0) {
        await db.collection<Omit<UserSemesterDB, '_id'>>(SEMESTER_COLLECTION)
            .insertMany(newSemestersToInsert);
    }

    // Update the path in-place on academicProfiles
    const updatedPaths = profile.paths.map(p => {
        if (p.id !== pathId) return p;
        const nextPath: AcademicPath = {
            id: p.id,
            cursus: newCursus,
            filiere: newFiliere,
            groupe: newGroupe,
            ...(normalizedBranch ? {branch: normalizedBranch} : {}),
            academicYear: newAcademicYear,
            isActive: p.isActive,
            createdAt: p.createdAt,
            ...(p.manualOfficialRanking && p.academicYear === newAcademicYear
                ? {manualOfficialRanking: p.manualOfficialRanking}
                : {})
        };
        return nextPath;
    });

    const result = await db.collection<AcademicProfileDB>(PROFILE_COLLECTION)
        .findOneAndUpdate(
            {userId: new ObjectId(userId)},
            {
                $set: {
                    paths: updatedPaths,
                    updatedAt: new Date()
                }
            },
            {returnDocument: 'after'}
        );

    if (!result.value) return null;

    return {
        profile: {
            ...result.value,
            _id: result.value._id.toString(),
            userId: result.value.userId.toString()
        },
        preservedGradesCount
    };
}

/**
 * Set a path as active
 */
export async function setActivePath(
    userId: string,
    pathId: string
): Promise<AcademicProfile | null> {
    const client = await clientPromise;
    const db = client.db();

    const profile = await db.collection<AcademicProfileDB>(PROFILE_COLLECTION)
        .findOne({userId: new ObjectId(userId)});

    if (!profile) return null;

    // Update paths: set all to inactive, then set the selected one to active
    const updatedPaths = profile.paths.map(p => ({
        ...p,
        isActive: p.id === pathId
    }));

    const result = await db.collection<AcademicProfileDB>(PROFILE_COLLECTION)
        .findOneAndUpdate(
            {userId: new ObjectId(userId)},
            {
                $set: {
                    paths: updatedPaths,
                    updatedAt: new Date()
                }
            },
            {returnDocument: 'after'}
        );

    if (!result.value) return null;

    return {
        ...result.value,
        _id: result.value._id.toString(),
        userId: result.value.userId.toString()
    };
}

/**
 * Remove an academic path (and promote another path to active if needed)
 */
export async function removeAcademicPath(
    userId: string,
    pathId: string
): Promise<boolean> {
    const client = await clientPromise;
    const db = client.db();

    const profile = await db.collection<AcademicProfileDB>(PROFILE_COLLECTION)
        .findOne({userId: new ObjectId(userId)});

    if (!profile) return false;

    const remainingPaths = profile.paths.filter(p => p.id !== pathId);
    if (remainingPaths.length === profile.paths.length) {
        return false;
    }

    // Ensure at least one remaining path is marked active (most recent academic year)
    if (remainingPaths.length > 0 && !remainingPaths.some(p => p.isActive)) {
        const sorted = [...remainingPaths].sort((a, b) => b.academicYear.localeCompare(a.academicYear));
        const newestId = sorted[0].id;
        for (const p of remainingPaths) {
            p.isActive = p.id === newestId;
        }
    }

    const result = await db.collection<AcademicProfileDB>(PROFILE_COLLECTION)
        .updateOne(
            {userId: new ObjectId(userId)},
            {
                $set: {
                    paths: remainingPaths,
                    updatedAt: new Date()
                }
            }
        );

    return result.modifiedCount > 0;
}

/**
 * Update or clear a user's manual official ranking on one of their academic paths.
 * Allowed even if the academic year is locked (since official jury results arrive at year end).
 */
export async function updateManualOfficialRanking(
    userId: string,
    pathId: string,
    ranking: ManualOfficialRanking | null
): Promise<AcademicProfile | null> {
    const client = await clientPromise;
    const db = client.db();

    const profile = await db.collection<AcademicProfileDB>(PROFILE_COLLECTION)
        .findOne({userId: new ObjectId(userId)});

    if (!profile) return null;

    const pathExists = profile.paths.some(p => p.id === pathId);
    if (!pathExists) return null;

    const updatedPaths = profile.paths.map(p => {
        if (p.id !== pathId) return p;
        if (!ranking) {
            // eslint-disable-next-line @typescript-eslint/no-unused-vars
            const {manualOfficialRanking: _, ...rest} = p;
            return rest;
        }
        return {
            ...p,
            manualOfficialRanking: {
                ...ranking,
                updatedAt: new Date()
            }
        };
    });

    const result = await db.collection<AcademicProfileDB>(PROFILE_COLLECTION)
        .findOneAndUpdate(
            {userId: new ObjectId(userId)},
            {
                $set: {
                    paths: updatedPaths,
                    updatedAt: new Date()
                }
            },
            {returnDocument: 'after'}
        );

    if (!result.value) return null;

    return {
        ...result.value,
        _id: result.value._id.toString(),
        userId: result.value.userId.toString()
    };
}
