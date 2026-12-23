import { Bytes, doc, getDoc, serverTimestamp, writeBatch } from 'firebase/firestore';
import { db } from '../lib/firebase';

// 私人同步：放在 guidelines/{自己的 uid} 底下，firestore.rules 只准本人讀寫。
// 不可改放 repo 或網站的 public/，那兩處不用登入就能下載。
const CHUNK = 900_000;      // Firestore 單一文件上限 1 MiB
const MAX = 9_000_000;      // 單次寫入上限約 10 MiB
const part = (uid: string, id: string) => doc(db, 'guidelines', uid, 'parts', id);

export interface CloudMeta { name: string; count: number; size: number; stamp: string }

export async function cloudMeta(uid: string): Promise<CloudMeta | null> {
  const snap = await getDoc(part(uid, 'meta'));
  return snap.exists() ? (snap.data() as CloudMeta) : null;
}

export async function cloudUpload(uid: string, name: string, file: Blob): Promise<string> {
  if (file.size > MAX) throw new Error('檔案超過 9 MB，只能存在這台裝置');
  const bytes = new Uint8Array(await file.arrayBuffer());
  const old = await cloudMeta(uid);
  const count = Math.ceil(bytes.length / CHUNK);
  const stamp = `${Date.now()}-${bytes.length}`;
  const batch = writeBatch(db); // 一次成功或一次失敗，不會留下半份
  for (let i = 0; i < count; i++) batch.set(part(uid, String(i)), { data: Bytes.fromUint8Array(bytes.subarray(i * CHUNK, (i + 1) * CHUNK)) });
  for (let i = count; i < (old?.count ?? 0); i++) batch.delete(part(uid, String(i)));
  batch.set(part(uid, 'meta'), { name, count, size: bytes.length, stamp, updatedAt: serverTimestamp() });
  await batch.commit();
  return stamp;
}

export async function cloudDownload(uid: string, meta: CloudMeta): Promise<Blob> {
  const parts = await Promise.all(Array.from({ length: meta.count }, async (_, i) => {
    const snap = await getDoc(part(uid, String(i)));
    if (!snap.exists()) throw new Error('雲端的 PDF 不完整，請重新選擇檔案');
    return (snap.data().data as Bytes).toUint8Array();
  }));
  const blob = new Blob(parts as BlobPart[], { type: 'application/pdf' });
  if (blob.size !== meta.size) throw new Error('雲端的 PDF 不完整，請重新選擇檔案');
  return blob;
}

export async function cloudRemove(uid: string) {
  const meta = await cloudMeta(uid);
  if (!meta) return;
  const batch = writeBatch(db);
  for (let i = 0; i < meta.count; i++) batch.delete(part(uid, String(i)));
  batch.delete(part(uid, 'meta'));
  await batch.commit();
}
