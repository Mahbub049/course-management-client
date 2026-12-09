// Use server-confirmed records only. Never replace the whole course-file state
// when a single document changes; preserve sections, suggestions and settings.
export function mergeCourseFileDocuments(state, courseId, rows, removedIds = []) {
  if (!state || String(state.course?.id) !== String(courseId)) return state;
  const incoming = Array.isArray(rows) ? rows : rows ? [rows] : [];
  const removed = new Set(removedIds.map(String));
  const documents = new Map((state.documents || [])
    .filter((doc) => !removed.has(String(doc.id || doc._id)))
    .map((doc) => [String(doc.id || doc._id), doc]));
  incoming.forEach((doc) => {
    if (!doc?.id && !doc?._id) return;
    const id = String(doc.id || doc._id);
    documents.set(id, { ...doc, id, section: String(doc.section || state.course.section || "").trim(), sourceCourseId: String(courseId), linkedFromSibling: false });
  });
  return { ...state, documents: [...documents.values()].sort((a, b) => String(a.itemKey).localeCompare(String(b.itemKey)) || String(a.createdAt || "").localeCompare(String(b.createdAt || ""))) };
}
