// Saves the picture of a subject (S-08): every link of the subject (same category, period and subject name, as the library groups them)
// gets the same value, so the card has one picture wherever the admin edits it. `image` comes from readSubjectImage (null clears it).
export function createSubjectImageStore({ getPool, clearMemo }) {
    async function setSubjectImage(category, semester, subjectTitle, image) {
        const result = await getPool().query(
            `UPDATE portal_resources
             SET subject_image_url = $4
             WHERE category = $1 AND semester = $2::INT AND LOWER(subject_title) = LOWER($3)`,
            [category, semester, subjectTitle, image]
        );
        clearMemo();
        return result.rowCount;
    }
    return { setSubjectImage };
}
