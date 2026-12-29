import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { getDownloadURL, ref, uploadString } from 'firebase/storage';
import { auth, db, handleFirestoreError, OperationType, storage } from './firebase.ts';
import type { AttendanceBackupMetadata, AttendanceEditAction, AttendanceStatus } from '../shared/types.ts';

export interface FirestoreAttendancePayload {
  studentId: number;
  studentCode: string;
  studentName: string;
  classLevel: string;
  subject: string;
  date: string; // YYYY-MM-DD
  status: AttendanceStatus;
  note?: string | null;
  markedByName: string;
}

export interface FirestoreAttendanceDoc {
  id: string;
  studentId: number;
  studentCode: string;
  studentName: string;
  classLevel: string;
  subject: string;
  date: string;
  status: AttendanceStatus;
  note: string;
  markedByUid: string;
  markedByName: string;
  updatedAt: string;
}

function sanitizeIdPart(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60) || 'item';
}

export function buildAttendanceDocId(date: string, studentId: number, subject: string): string {
  return `${date}_${studentId}_${sanitizeIdPart(subject)}`.slice(0, 128);
}

function clampString(value: string | null | undefined, maxLen: number): string {
  return (value ?? '').trim().slice(0, maxLen);
}

export function isFirebaseTeacherSignedIn(): boolean {
  return Boolean(auth.currentUser && auth.currentUser.email);
}

export async function syncAttendanceRecordToFirestore(payload: FirestoreAttendancePayload): Promise<boolean> {
  const user = auth.currentUser;
  if (!user) return false;
  const docId = buildAttendanceDocId(payload.date, payload.studentId, payload.subject);
  const path = `attendance/${docId}`;
  try {
    await setDoc(doc(db, 'attendance', docId), {
      studentId: Number(payload.studentId),
      studentCode: clampString(payload.studentCode, 40),
      studentName: clampString(payload.studentName, 120),
      classLevel: clampString(payload.classLevel, 50),
      subject: clampString(payload.subject, 60),
      date: payload.date,
      status: payload.status,
      note: clampString(payload.note, 200),
      markedByUid: user.uid,
      markedByName: clampString(payload.markedByName || user.displayName || 'Teacher', 120),
      updatedAt: serverTimestamp(),
    });
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteAttendanceFromFirestore(
  date: string,
  studentId: number,
  subject: string,
): Promise<boolean> {
  const user = auth.currentUser;
  if (!user) return false;
  const docId = buildAttendanceDocId(date, studentId, subject);
  const path = `attendance/${docId}`;
  try {
    await deleteDoc(doc(db, 'attendance', docId));
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function syncAttendanceHistoryToFirestore(params: {
  studentId: number;
  studentCode: string;
  studentName: string;
  classLevel: string;
  subject: string;
  date: string;
  action: AttendanceEditAction;
  previousStatus?: AttendanceStatus | null;
  newStatus?: AttendanceStatus | null;
  reason?: string | null;
  editedByName: string;
}): Promise<boolean> {
  const user = auth.currentUser;
  if (!user) return false;
  const docId = `${params.date}_${params.studentId}_${Date.now()}`.slice(0, 128);
  const path = `attendanceEditHistory/${docId}`;
  try {
    await setDoc(doc(db, 'attendanceEditHistory', docId), {
      studentId: Number(params.studentId),
      studentCode: clampString(params.studentCode, 40),
      studentName: clampString(params.studentName, 120),
      classLevel: clampString(params.classLevel, 50),
      subject: clampString(params.subject, 60),
      date: params.date,
      action: params.action,
      previousStatus: params.previousStatus ?? 'None',
      newStatus: params.newStatus ?? 'None',
      reason: clampString(params.reason, 240),
      editedByUid: user.uid,
      editedByName: clampString(params.editedByName || user.displayName || 'Teacher', 120),
      editedAt: serverTimestamp(),
    });
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function syncAttendanceBatchToFirestore(records: FirestoreAttendancePayload[]): Promise<number> {
  const user = auth.currentUser;
  if (!user || records.length === 0) return 0;

  let synced = 0;
  const chunkSize = 400;
  for (let i = 0; i < records.length; i += chunkSize) {
    const chunk = records.slice(i, i + chunkSize);
    const batch = writeBatch(db);
    for (const payload of chunk) {
      const docId = buildAttendanceDocId(payload.date, payload.studentId, payload.subject);
      batch.set(doc(db, 'attendance', docId), {
        studentId: Number(payload.studentId),
        studentCode: clampString(payload.studentCode, 40),
        studentName: clampString(payload.studentName, 120),
        classLevel: clampString(payload.classLevel, 50),
        subject: clampString(payload.subject, 60),
        date: payload.date,
        status: payload.status,
        note: clampString(payload.note, 200),
        markedByUid: user.uid,
        markedByName: clampString(payload.markedByName || user.displayName || 'Teacher', 120),
        updatedAt: serverTimestamp(),
      });
    }
    try {
      await batch.commit();
      synced += chunk.length;
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'attendance');
    }
  }
  return synced;
}

export function subscribeToAttendanceDate(
  date: string,
  onData: (docs: FirestoreAttendanceDoc[]) => void,
  onError?: (message: string) => void,
): Unsubscribe | null {
  if (!auth.currentUser) return null;
  const q = query(collection(db, 'attendance'), where('date', '==', date), limit(300));
  return onSnapshot(
    q,
    (snap) => {
      const rows: FirestoreAttendanceDoc[] = snap.docs.map((d) => {
        const raw = d.data() as Record<string, unknown>;
        const ts = raw.updatedAt as { toDate?: () => Date } | undefined;
        return {
          id: d.id,
          studentId: Number(raw.studentId ?? 0),
          studentCode: String(raw.studentCode ?? ''),
          studentName: String(raw.studentName ?? ''),
          classLevel: String(raw.classLevel ?? ''),
          subject: String(raw.subject ?? ''),
          date: String(raw.date ?? date),
          status: raw.status === 'Absent' ? 'Absent' : 'Present',
          note: String(raw.note ?? ''),
          markedByUid: String(raw.markedByUid ?? ''),
          markedByName: String(raw.markedByName ?? ''),
          updatedAt: ts && typeof ts.toDate === 'function' ? ts.toDate().toISOString() : new Date().toISOString(),
        };
      });
      onData(rows);
    },
    (err) => {
      console.warn('Firestore attendance listener error:', err);
      onError?.(err.message);
    },
  );
}

export async function backupAttendanceSnapshotToStorage(params: {
  label: string;
  classLevel: string;
  recordCount: number;
  payload: unknown;
  createdByName: string;
}): Promise<AttendanceBackupMetadata> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Sign in with Google as Teacher to create Firebase Cloud Storage backups.');
  }
  const safeLabel = sanitizeIdPart(params.label);
  const stamp = Date.now();
  const fileName = `attendance-${safeLabel}-${stamp}.json`.slice(0, 140);
  const storagePath = `attendance-backups/${user.uid}/${fileName}`;
  const jsonContent = JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      center: 'Dhanush Tuition Center',
      label: params.label,
      classLevel: params.classLevel,
      recordCount: params.recordCount,
      data: params.payload,
    },
    null,
    2,
  );

  const storageRef = ref(storage, storagePath);
  await uploadString(storageRef, jsonContent, 'raw', { contentType: 'application/json' });
  const downloadUrl = await getDownloadURL(storageRef);

  const docId = `bk_${stamp}_${safeLabel}`.slice(0, 128);
  const path = `attendanceBackups/${docId}`;
  try {
    await setDoc(doc(db, 'attendanceBackups', docId), {
      fileName: clampString(fileName, 140),
      storagePath: clampString(storagePath, 260),
      downloadUrl: clampString(downloadUrl, 1000),
      label: clampString(params.label, 120),
      classLevel: clampString(params.classLevel, 50),
      recordCount: Math.max(0, Math.floor(params.recordCount)),
      createdByUid: user.uid,
      createdByName: clampString(params.createdByName || user.displayName || 'Teacher', 120),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }

  return {
    id: docId,
    fileName,
    storagePath,
    downloadUrl,
    label: params.label,
    classLevel: params.classLevel,
    recordCount: params.recordCount,
    createdByUid: user.uid,
    createdByName: params.createdByName,
    createdAt: new Date().toISOString(),
  };
}

export async function listAttendanceBackups(): Promise<AttendanceBackupMetadata[]> {
  if (!auth.currentUser) return [];
  const q = query(collection(db, 'attendanceBackups'), orderBy('createdAt', 'desc'), limit(20));
  try {
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const raw = d.data() as Record<string, unknown>;
      const ts = raw.createdAt as { toDate?: () => Date } | undefined;
      return {
        id: d.id,
        fileName: String(raw.fileName ?? ''),
        storagePath: String(raw.storagePath ?? ''),
        downloadUrl: String(raw.downloadUrl ?? ''),
        label: String(raw.label ?? ''),
        classLevel: String(raw.classLevel ?? ''),
        recordCount: Number(raw.recordCount ?? 0),
        createdByUid: String(raw.createdByUid ?? ''),
        createdByName: String(raw.createdByName ?? ''),
        createdAt: ts && typeof ts.toDate === 'function' ? ts.toDate().toISOString() : '',
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'attendanceBackups');
  }
}
