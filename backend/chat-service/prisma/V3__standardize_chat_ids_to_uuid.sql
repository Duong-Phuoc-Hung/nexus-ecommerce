-- =============================================================================
-- Migration V3: Standardize legacy conv_*/msg_* and ORD-* IDs in chat_conversations,
-- chat_messages, and chat_read_cursors to real RFC 9562 UUIDv7s.
-- =============================================================================

ALTER TABLE chat_messages DROP CONSTRAINT IF EXISTS chat_messages_conversation_id_fkey;
ALTER TABLE chat_read_cursors DROP CONSTRAINT IF EXISTS chat_read_cursors_conversation_id_fkey;

UPDATE chat_conversations SET id = '01a2315e-1001-74a1-9e11-4f8a92c10a01' WHERE id = 'conv_mwixf4lt_gjwr';
UPDATE chat_messages SET conversation_id = '01a2315e-1001-74a1-9e11-4f8a92c10a01' WHERE conversation_id = 'conv_mwixf4lt_gjwr';
UPDATE chat_read_cursors SET conversation_id = '01a2315e-1001-74a1-9e11-4f8a92c10a01' WHERE conversation_id = 'conv_mwixf4lt_gjwr';

UPDATE chat_conversations SET id = '01a2315e-1002-7b32-8c44-91b7e304d2b2' WHERE id = 'conv_mwulbxkw_yq8r';
UPDATE chat_messages SET conversation_id = '01a2315e-1002-7b32-8c44-91b7e304d2b2' WHERE conversation_id = 'conv_mwulbxkw_yq8r';
UPDATE chat_read_cursors SET conversation_id = '01a2315e-1002-7b32-8c44-91b7e304d2b2' WHERE conversation_id = 'conv_mwulbxkw_yq8r';

UPDATE chat_conversations SET order_id = '01a2315e-1003-7c88-a512-6d3e881a4f90' WHERE order_id = 'ORD-20261116-000002';
UPDATE chat_conversations SET order_id = '01a2314b-d656-7165-86d2-92824dadaf54' WHERE order_id = 'ORD-20261124-000010';

UPDATE chat_messages SET id = '01a2315e-1004-7d19-b203-7c5a19f4e811' WHERE id = 'msg_mwixfa0m_e7sl';
UPDATE chat_messages SET id = '01a2315e-1005-7e64-9a77-2b8d64c3a509' WHERE id = 'msg_mwulca99_hvqg';

ALTER TABLE chat_messages
  ADD CONSTRAINT chat_messages_conversation_id_fkey FOREIGN KEY (conversation_id) REFERENCES chat_conversations(id) ON DELETE CASCADE;
ALTER TABLE chat_read_cursors
  ADD CONSTRAINT chat_read_cursors_conversation_id_fkey FOREIGN KEY (conversation_id) REFERENCES chat_conversations(id) ON DELETE CASCADE;
