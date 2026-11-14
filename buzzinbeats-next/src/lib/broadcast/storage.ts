import "server-only";
import { S3Client, CreateMultipartUploadCommand, UploadPartCommand, CompleteMultipartUploadCommand, AbortMultipartUploadCommand, HeadObjectCommand, GetObjectCommand, DeleteObjectCommand, ListPartsCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

export const PART_SIZE = 16 * 1024 * 1024;
const client = new S3Client({ region: "auto", endpoint: process.env.R2_ENDPOINT,
  credentials: { accessKeyId: process.env.R2_ACCESS_KEY_ID!, secretAccessKey: process.env.R2_SECRET_ACCESS_KEY! } });
const bucket = () => process.env.BROADCAST_R2_BUCKET || process.env.R2_PRIVATE_BUCKET!;
export async function startUpload(key: string, contentType: string) {
  const result = await client.send(new CreateMultipartUploadCommand({ Bucket: bucket(), Key: key, ContentType: contentType }));
  return result.UploadId!;
}
export async function partUrl(key: string, uploadId: string, part: number, size: number) {
  return getSignedUrl(client, new UploadPartCommand({ Bucket: bucket(), Key: key, UploadId: uploadId, PartNumber: part, ContentLength: size }), { expiresIn: 3600 });
}
export async function uploadedParts(key: string, uploadId: string) {
  const result = await client.send(new ListPartsCommand({ Bucket: bucket(), Key: key, UploadId: uploadId }));
  return result.Parts ?? [];
}
export async function finishUpload(key: string, uploadId: string, expectedSize: number) {
  const parts = await uploadedParts(key, uploadId);
  if (parts.reduce((n, p) => n + (p.Size || 0), 0) !== expectedSize) throw new Error("Upload is incomplete. Resume the upload before saving.");
  await client.send(new CompleteMultipartUploadCommand({ Bucket: bucket(), Key: key, UploadId: uploadId,
    MultipartUpload: { Parts: parts.map(p => ({ PartNumber: p.PartNumber, ETag: p.ETag })) } }));
  await verifyObject(key, expectedSize);
}
export async function verifyObject(key: string, size: number) {
  const head = await client.send(new HeadObjectCommand({ Bucket: bucket(), Key: key }));
  if (head.ContentLength !== size) throw new Error("Uploaded size does not match the reserved storage.");
}
export async function abortUpload(key: string, uploadId: string) {
  await client.send(new AbortMultipartUploadCommand({ Bucket: bucket(), Key: key, UploadId: uploadId }));
}
export async function mediaUrl(key: string) {
  return getSignedUrl(client, new GetObjectCommand({ Bucket: bucket(), Key: key }), { expiresIn: 6 * 3600 });
}
export async function removeObject(key: string) {
  await client.send(new DeleteObjectCommand({ Bucket: bucket(), Key: key }));
}
