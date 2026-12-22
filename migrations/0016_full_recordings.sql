-- One full recording per dataset, to download: every file it came with, packed
-- into one .tar by scripts/pack-recording.mjs. Who may download it is
-- `buyer_original_access`, the same as the dataset's other originals.

CREATE TABLE IF NOT EXISTS sample_room_recordings (
  dataset_ref TEXT PRIMARY KEY,
  object_key TEXT NOT NULL UNIQUE,
  filename TEXT NOT NULL,
  files INTEGER NOT NULL CHECK (files > 0),
  size_bytes BIGINT NOT NULL CHECK (size_bytes > 0),
  added_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO sample_room_recordings (dataset_ref, object_key, filename, files, size_bytes) VALUES
  ('BTR-010', 'emea/sample-room/2b353afe-18c0-4696-b7ac-309353661887/BTR-010-telecom-and-networks-full-recording.tar', 'BTR-010-telecom-and-networks-full-recording.tar', 14, 4643639296),
  ('BTR-011', 'emea/sample-room/69a0763c-8d44-4319-b543-c90f75dc92b8/BTR-011-water-production-full-recording.tar', 'BTR-011-water-production-full-recording.tar', 14, 474068480),
  ('BTR-012', 'emea/sample-room/29c29e89-049d-4f50-9aa0-a3c606312fe9/BTR-012-woodwork-full-recording.tar', 'BTR-012-woodwork-full-recording.tar', 14, 2190337024),
  ('BTR-013', 'emea/sample-room/94fcd3c3-bbc9-4caa-9054-3d272741b78f/BTR-013-food-full-recording.tar', 'BTR-013-food-full-recording.tar', 14, 2617970688),
  ('BTR-014', 'emea/sample-room/0acef46b-5c9d-4bf5-aae8-183f08fbe842/BTR-014-retail-full-recording.tar', 'BTR-014-retail-full-recording.tar', 14, 695060992),
  ('BTR-015', 'emea/sample-room/4a7effeb-9cdd-48df-bbc9-8bee511b8100/BTR-015-construction-full-recording.tar', 'BTR-015-construction-full-recording.tar', 14, 2116032512)
ON CONFLICT DO NOTHING;
