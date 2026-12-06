-- Gate: lớp A (thêm cột, default hằng số).
ALTER TABLE "notes" ADD COLUMN "pinned" BOOLEAN NOT NULL DEFAULT false;
