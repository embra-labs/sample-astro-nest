-- Gate: lớp C (CREATE INDEX khoá ghi bảng notes lúc tạo index). Xem README, mục "Demo migration lớp C".
CREATE INDEX "notes_pinned_created_at_idx" ON "notes"("pinned", "created_at" DESC);
