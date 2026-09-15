INSERT INTO public.vocabulary_items (english_text, vietnamese_meaning, note)
SELECT seed.english_text, seed.vietnamese_meaning, seed.note
FROM (
  VALUES
    ('How''s everything going?', 'Mọi việc thế nào rồi?', 'Cách hỏi thăm thân mật'),
    ('I hope you''re doing well', 'Tôi hy vọng bạn vẫn ổn', 'you''re = you are'),
    ('I''m just writing to say', 'Tôi chỉ muốn viết để nói', 'I''m = I am'),
    ('a huge thank you', 'một lời cảm ơn rất lớn', 'huge = to lớn (thân mật)'),
    ('you really saved me', 'bạn thực sự đã cứu tôi', 'Không dùng trong Formal'),
    ('To be honest', 'Thành thật mà nói', 'Cụm mở đầu thân mật'),
    ('completely lost', 'hoàn toàn mù tịt, không hiểu gì', 'lost = lạc lối, không hiểu'),
    ('study sessions', 'các buổi học nhóm', 'session = buổi, phiên'),
    ('finally understood', 'cuối cùng đã hiểu', 'finally = cuối cùng'),
    ('not giving up on me', 'không bỏ rơi tôi', 'give up on someone = từ bỏ ai'),
    ('stressed out', 'căng thẳng cực độ', 'Thông dụng trong Informal'),
    ('wanted to quit', 'muốn bỏ cuộc', 'quit = từ bỏ'),
    ('chill out', 'bình tĩnh, thư giãn', 'Rất Informal'),
    ('keep going', 'tiếp tục cố gắng', 'keep + V-ing'),
    ('meant a lot to me', 'rất có ý nghĩa với tôi', 'mean a lot = rất quan trọng'),
    ('passed with flying colors', 'đỗ với điểm số rất cao', 'Thành ngữ hay dùng'),
    ('Let''s meet up', 'Hãy gặp nhau', 'Let''s = Let us (rủ rê)'),
    ('My treat!', 'Tôi bao bạn!', 'Nghĩa là I will pay'),
    ('Write back soon!', 'Viết thư lại sớm nhé!', 'Kết thư Informal'),
    ('Cheers', 'Thân ái / Chào bạn', 'Cách kết thư rất thân mật')
) AS seed(english_text, vietnamese_meaning, note)
WHERE NOT EXISTS (SELECT 1 FROM public.vocabulary_items);
