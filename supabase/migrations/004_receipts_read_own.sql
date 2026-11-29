-- Окуучу өз папкасындагы чектерди гана окуй алат (receipts/<user_id>/...). Жазуу — сервер аркылуу гана.
drop policy if exists "read own receipts" on storage.objects;
create policy "read own receipts" on storage.objects for select to authenticated
  using (bucket_id = 'receipts' and (storage.foldername(name))[1] = auth.uid()::text);
