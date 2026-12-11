import clientPromise from "../mongodb";
import { ObjectId } from "mongodb";
import {
    UserSemesterDB,
    UserSemester,
    UE,
    SubGradeEntry,
    AcademicYearTemplateDB
} from "./types";
import {
    calculateSemesterAverage,
    calculateECTSObtained,
    isSemesterLocked,
    normalizeUEsWithSubGrades,
    parseGradeStatus
} from "./utils";

const SEMESTER_COLLECTION = "userSemesters";
const YEAR_TEMPLATE_COLLECTION = "academicYearTemplates";

/**
 * Get all semesters for a user
 */
export async function getUserSemesters(userId: string): Promise<UserSemester[]> {
    const client = await clientPromise;
    const db = client.db();

    const semesters = await db.collection<UserSemesterDB>(SEMESTER_COLLECTION)
        .find({ userId: new ObjectId(userId) })
        .sort({ academicYear: -1, semester: 1 })
        .toArray();

    return semesters.map(semester => ({
        ...semester,
        locked: isSemesterLocked(semester),
        _id: semester._id.toString(),
        userId: semester.userId.toString(),
        templateId: semester.templateId.toString()
    }));
}

/**
 * Get semester by ID
 */
export async function getSemesterById(semesterId: string): Promise<UserSemester | null> {
    const client = await clientPromise;
    const db = client.db();

    const semester = await db.collection<UserSemesterDB>(SEMESTER_COLLECTION)
        .findOne({ _id: new ObjectId(semesterId) });

    if (!semester) return null;

    return {
        ...semester,
        locked: isSemesterLocked(semester),
        _id: semester._id.toString(),
        userId: semester.userId.toString(),
        templateId: semester.templateId.toString()
    };
}

const MAX_SUB_GRADES_PER_ENTRY = 50;

function clampGradeValue(value: unknown, maxGrade: number): number | null {
    if (value === null || value === undefined) return null;
    if (typeof value !== "number" || !Number.isFinite(value)) return null;
    const upperBound = Number.isFinite(maxGrade) && maxGrade > 0 ? maxGrade : 20;
    return Math.min(Math.max(value, 0), upperBound);
}

function sanitizeSubGrades(
    incomingSubGrades: unknown,
    parentMaxGrade: number
): SubGradeEntry[] | undefined {
    if (!Array.isArray(incomingSubGrades) || incomingSubGrades.length === 0) {
        return undefined;
    }

    const fallbackMaxGrade = Number.isFinite(parentMaxGrade) && parentMaxGrade > 0 ? parentMaxGrade : 20;

    return incomingSubGrades
        .slice(0, MAX_SUB_GRADES_PER_ENTRY)
        .filter((sg): sg is Record<string, unknown> => Boolean(sg) && typeof sg === "object")
        .map((sg, idx) => {
            const rawMax = typeof sg.maxGrade === "number" && Number.isFinite(sg.maxGrade) && sg.maxGrade > 0
                ? Math.min(sg.maxGrade, 1000)
                : fallbackMaxGrade;
            const rawCoef = typeof sg.coefficient === "number" && Number.isFinite(sg.coefficient) && sg.coefficient > 0
                ? Math.min(sg.coefficient, 100)
                : 1;
            const id = typeof sg.id === "string" && sg.id.trim().length > 0
                ? sg.id.trim().slice(0, 100)
                : `sub_${idx}`;
            const name = typeof sg.name === "string"
                ? sg.name.trim().slice(0, 100)
                : `Note ${idx + 1}`;

            const status = parseGradeStatus(sg.status);

            return {
                id,
                name,
                grade: status ? null : clampGradeValue(sg.grade, rawMax),
                ...(status ? { status } : {}),
                maxGrade: rawMax,
                coefficient: rawCoef,
            };
        });
}

/**
 * Update grades in a semester.
 * Merges ONLY user grade values (grade, subGrades) onto the canonical semester/template structure
 * so clients cannot alter coefficients, ECTS, or maxGrade.
 */
export async function updateSemesterGrades(
    semesterId: string,
    ues: UE[]
): Promise<UserSemester | null> {
    const client = await clientPromise;
    const db = client.db();

    const existingSemester = await db.collection<UserSemesterDB>(SEMESTER_COLLECTION)
        .findOne({ _id: new ObjectId(semesterId) });

    if (!existingSemester) return null;

    // Resolve canonical structure from the template if present, otherwise fall back to stored semester UEs
    let canonicalUes: UE[] = existingSemester.ues;
    if (existingSemester.templateId) {
        const templateObjectId = existingSemester.templateId instanceof ObjectId
            ? existingSemester.templateId
            : ObjectId.isValid(String(existingSemester.templateId))
                ? new ObjectId(String(existingSemester.templateId))
                : null;

        if (templateObjectId) {
            const template = await db.collection<AcademicYearTemplateDB>(YEAR_TEMPLATE_COLLECTION)
                .findOne({ _id: templateObjectId });
            const templateSemester = template?.semesters.find(
                (s) => s.semester === existingSemester.semester
            );
            if (templateSemester && Array.isArray(templateSemester.ues) && templateSemester.ues.length > 0) {
                canonicalUes = templateSemester.ues;
            }
        }
    }

    const incomingUes = Array.isArray(ues) ? ues : [];

    // Merge ONLY grade values and subGrades from incoming payload onto canonical structure
    const mergedUes: UE[] = canonicalUes.map((baseUE) => {
        const incomingUE = incomingUes.find(
            (u) => u && (u.id === baseUE.id || (baseUE.code && u.code === baseUE.code))
        );
        const incomingModules = Array.isArray(incomingUE?.modules) ? incomingUE.modules : [];

        return {
            ...baseUE,
            modules: baseUE.modules.map((baseModule) => {
                const incomingModule = incomingModules.find(
                    (m) => m && (m.id === baseModule.id || (baseModule.code && m.code === baseModule.code))
                );
                const incomingGrades = Array.isArray(incomingModule?.grades) ? incomingModule.grades : [];

                return {
                    ...baseModule,
                    grades: baseModule.grades.map((baseGrade) => {
                        const incomingGrade = incomingGrades.find(
                            (g) => g && (
                                g.id === baseGrade.id ||
                                (g.type === baseGrade.type && g.name === baseGrade.name)
                            )
                        );

                        const sanitizedSubGrades = sanitizeSubGrades(
                            incomingGrade?.subGrades,
                            baseGrade.maxGrade
                        );

                        if (sanitizedSubGrades && sanitizedSubGrades.length > 0) {
                            return {
                                id: baseGrade.id,
                                type: baseGrade.type,
                                name: baseGrade.name,
                                coefficient: baseGrade.coefficient,
                                maxGrade: baseGrade.maxGrade,
                                ...(baseGrade.date ? { date: baseGrade.date } : {}),
                                grade: null,
                                subGrades: sanitizedSubGrades,
                            };
                        }

                        const sanitizedStatus = parseGradeStatus(incomingGrade?.status);

                        return {
                            id: baseGrade.id,
                            type: baseGrade.type,
                            name: baseGrade.name,
                            coefficient: baseGrade.coefficient,
                            maxGrade: baseGrade.maxGrade,
                            ...(baseGrade.date ? { date: baseGrade.date } : {}),
                            grade: sanitizedStatus ? null : clampGradeValue(incomingGrade?.grade, baseGrade.maxGrade),
                            ...(sanitizedStatus ? { status: sanitizedStatus } : {}),
                        };
                    }),
                    average: null,
                };
            }),
            average: null,
        };
    });

    // Ensure composed sub-grades are synced to their parent GradeEntry and averages recalculated
    const normalizedUes = normalizeUEsWithSubGrades(mergedUes);

    // Calculate new average and ECTS
    const { average } = calculateSemesterAverage(normalizedUes);
    const ectsObtained = calculateECTSObtained(normalizedUes);
    const totalECTS = normalizedUes.reduce((sum, ue) => sum + ue.ects, 0);

    const result = await db.collection<UserSemesterDB>(SEMESTER_COLLECTION)
        .findOneAndUpdate(
            { _id: new ObjectId(semesterId) },
            {
                $set: {
                    ues: normalizedUes,
                    totalECTS,
                    average,
                    ectsObtained,
                    updatedAt: new Date()
                }
            },
            { returnDocument: 'after' }
        );

    if (!result.value) return null;

    return {
        ...result.value,
        locked: isSemesterLocked(result.value),
        _id: result.value._id.toString(),
        userId: result.value.userId.toString(),
        templateId: result.value.templateId.toString()
    };
}

/**
 * Update the branch of a semester
 */
export async function updateSemesterBranch(
    semesterId: string,
    branch: string
): Promise<UserSemester | null> {
    const client = await clientPromise;
    const db = client.db();

    const result = await db.collection<UserSemesterDB>(SEMESTER_COLLECTION)
        .findOneAndUpdate(
            { _id: new ObjectId(semesterId) },
            {
                $set: {
                    branch,
                    updatedAt: new Date()
                }
            },
            { returnDocument: 'after' }
        );

    if (!result.value) return null;

    return {
        ...result.value,
        _id: result.value._id.toString(),
        userId: result.value.userId.toString(),
        templateId: result.value.templateId.toString()
    };
}

/**
 * Lock/unlock a semester
 */
export async function toggleSemesterLock(semesterId: string): Promise<UserSemester | null> {
    const client = await clientPromise;
    const db = client.db();

    const semester = await db.collection<UserSemesterDB>(SEMESTER_COLLECTION)
        .findOne({ _id: new ObjectId(semesterId) });

    if (!semester) return null;

    const result = await db.collection<UserSemesterDB>(SEMESTER_COLLECTION)
        .findOneAndUpdate(
            { _id: new ObjectId(semesterId) },
            {
                $set: {
                    locked: !semester.locked,
                    updatedAt: new Date()
                }
            },
            { returnDocument: 'after' }
        );

    if (!result.value) return null;

    return {
        ...result.value,
        _id: result.value._id.toString(),
        userId: result.value.userId.toString(),
        templateId: result.value.templateId.toString()
    };
}

/**
 * Delete a semester
 */
export async function deleteSemester(semesterId: string): Promise<boolean> {
    const client = await clientPromise;
    const db = client.db();

    const result = await db.collection<UserSemesterDB>(SEMESTER_COLLECTION)
        .deleteOne({ _id: new ObjectId(semesterId) });

    return result.deletedCount > 0;
}

/**
 * Sync user semesters with an updated year template
 * This updates all user semesters that use this template
 * Preserves existing user grades while updating structure
 * Also creates new semesters if they were added to the template
 */
export async function syncUserSemestersWithYearTemplate(templateId: string): Promise<number> {
    const client = await clientPromise;
    const db = client.db();

    // Get the year template
    const template = await db.collection<AcademicYearTemplateDB>(YEAR_TEMPLATE_COLLECTION)
        .findOne({ _id: new ObjectId(templateId) });

    if (!template) return 0;

    // Find all user semesters that match this template's profile
    // (same cursus, filiere, groupe, academicYear)
    const userSemesters = await db.collection<UserSemesterDB>(SEMESTER_COLLECTION)
        .find({
            cursus: template.cursus,
            filiere: template.filiere,
            groupe: template.groupe,
            academicYear: template.academicYear
        })
        .toArray();

    let updatedCount = 0;

    // Group user semesters by userId to identify which users have which semesters
    const userSemesterMap = new Map<string, UserSemesterDB[]>();
    for (const userSemester of userSemesters) {
        const userIdStr = userSemester.userId.toString();
        if (!userSemesterMap.has(userIdStr)) {
            userSemesterMap.set(userIdStr, []);
        }
        userSemesterMap.get(userIdStr)!.push(userSemester);
    }

    // Process each user
    for (const [userIdStr, userSemesterList] of userSemesterMap) {
        const existingSemesterNumbers = new Set(userSemesterList.map(s => s.semester));
        const firstUserSemester = userSemesterList[0]; // Used to get user info

        // Check for missing semesters and create them
        for (const templateSemester of template.semesters) {
            if (!existingSemesterNumbers.has(templateSemester.semester)) {
                // This semester doesn't exist for the user, create it
                const newUEs: UE[] = templateSemester.ues.map(templateUE => ({
                    ...templateUE,
                    modules: templateUE.modules.map(templateModule => ({
                        ...templateModule,
                        grades: templateModule.grades.map(templateGrade => ({
                            ...templateGrade,
                            grade: null
                        })),
                        average: null
                    })),
                    average: null
                }));

                const newSemester: Omit<UserSemesterDB, '_id'> = {
                    userId: new ObjectId(userIdStr),
                    userEmail: firstUserSemester.userEmail,
                    templateId: template._id,
                    templateVersion: template.version,
                    name: templateSemester.name,
                    code: `${template.code}_S${templateSemester.semester}`,
                    cursus: template.cursus,
                    filiere: template.filiere,
                    groupe: template.groupe,
                    branch: firstUserSemester.branch || "",
                    semester: templateSemester.semester,
                    academicYear: template.academicYear,
                    ues: newUEs,
                    totalECTS: templateSemester.totalECTS,
                    average: null,
                    ectsObtained: null,
                    locked: false,
                    createdAt: new Date(),
                    updatedAt: new Date()
                };

                await db.collection<UserSemesterDB>(SEMESTER_COLLECTION).insertOne(newSemester as UserSemesterDB);
                updatedCount++;
            }
        }

        // Update existing semesters
        for (const userSemester of userSemesterList) {
            // Find the matching semester data in the template
            const templateSemester = template.semesters.find(s => s.semester === userSemester.semester);

            if (!templateSemester) {
                // Semester no longer exists in template, skip it
                continue;
            }

            // Merge new template structure with existing user grades
            const updatedUEs: UE[] = templateSemester.ues.map(templateUE => {
                // Find existing UE data from user
                const existingUE = userSemester.ues.find(ue => ue.id === templateUE.id || ue.code === templateUE.code);

                return {
                    ...templateUE,
                    modules: templateUE.modules.map(templateModule => {
                        // Find existing module data
                        const existingModule = existingUE?.modules.find(
                            m => m.id === templateModule.id || m.code === templateModule.code
                        );

                        return {
                            ...templateModule,
                            grades: templateModule.grades.map(templateGrade => {
                                // Find existing grade
                                const existingGrade = existingModule?.grades.find(
                                    g => g.id === templateGrade.id || (g.type === templateGrade.type && g.name === templateGrade.name)
                                );

                                if (existingGrade) {
                                    // Keep user's grade, status, and sub-grades while updating structure from template
                                    return {
                                        ...templateGrade,
                                        grade: existingGrade.grade,
                                        ...(existingGrade.status ? { status: existingGrade.status } : {}),
                                        ...(existingGrade.subGrades && existingGrade.subGrades.length > 0
                                            ? { subGrades: existingGrade.subGrades }
                                            : {})
                                    };
                                } else {
                                    // New grade added to template
                                    return {
                                        ...templateGrade,
                                        grade: null
                                    };
                                }
                            }),
                            average: existingModule?.average || null
                        };
                    }),
                    average: existingUE?.average || null
                };
            });

            const normalizedUEs = normalizeUEsWithSubGrades(updatedUEs);

            // Recalculate averages
            const { average } = calculateSemesterAverage(normalizedUEs);
            const ectsObtained = calculateECTSObtained(normalizedUEs);

            // Update user semester
            await db.collection<UserSemesterDB>(SEMESTER_COLLECTION)
                .updateOne(
                    { _id: userSemester._id },
                    {
                        $set: {
                            ues: normalizedUEs,
                            average,
                            ectsObtained,
                            totalECTS: templateSemester.totalECTS,
                            templateVersion: template.version,
                            name: templateSemester.name,
                            updatedAt: new Date()
                        }
                    }
                );

            updatedCount++;
        }
    }

    return updatedCount;
}

