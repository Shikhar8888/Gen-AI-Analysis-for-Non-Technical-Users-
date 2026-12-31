"""Optional private S3-compatible storage. Existing Neon blobs stay readable."""
import gzip
import os
from pathlib import Path
from fastapi import HTTPException
from database.models import DatasetFile, StoredObject


def _bucket():
    import boto3
    return boto3.client("s3", endpoint_url=os.getenv("S3_ENDPOINT_URL"))


def persist(db, record, contents):
    # CSVs shrink ~5x: less Postgres storage and a far smaller bytea query in memory on a 512 MB instance.
    contents = gzip.compress(contents, compresslevel=6, mtime=0)
    bucket = os.getenv("S3_BUCKET")
    if not bucket:
        if db.get(StoredObject, record.dataset_id):
            raise HTTPException(503, "Storage configuration is missing.")
        db.merge(DatasetFile(dataset_id=record.dataset_id, contents=contents))
        return
    key = f"aether/{record.user_id}/{Path(record.filepath).name}"
    _bucket().put_object(Bucket=bucket, Key=key, Body=contents)
    db.merge(StoredObject(dataset_id=record.dataset_id, bucket=bucket, key=key))
    db.query(DatasetFile).filter_by(dataset_id=record.dataset_id).delete()


def restore(db, record):
    obj = db.get(StoredObject, record.dataset_id)
    if obj:
        data = _bucket().get_object(Bucket=obj.bucket, Key=obj.key)["Body"].read()
    else:
        blob = db.get(DatasetFile, record.dataset_id)
        if not blob:
            raise HTTPException(410, "Source unavailable. Please upload a new copy.")
        data = bytes(blob.contents)
    # Older uploads were stored uncompressed; CSV, xlsx (PK) and xls never start with the gzip magic.
    return gzip.decompress(data) if data[:2] == b"\x1f\x8b" else data


def discard(db, record):
    obj = db.get(StoredObject, record.dataset_id)
    if obj:
        _bucket().delete_object(Bucket=obj.bucket, Key=obj.key)
        db.delete(obj)
    db.query(DatasetFile).filter_by(dataset_id=record.dataset_id).delete()
