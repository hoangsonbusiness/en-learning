import { describe, expect, it } from 'vitest';
import { validateEpisodeBody } from './listening';

function validBody(overrides: Record<string, unknown> = {}) {
  return {
    slug: 'office-small-talk-01',
    title: 'Small talk ở văn phòng',
    topic: 'Office small talk',
    level: 'A2-B1',
    audioUrl: 'https://github.com/hoangsonbusiness/en-learning/releases/download/listen-office-small-talk-01/episode.mp3',
    audioBytes: 2891234,
    durationMs: 372000,
    lines: [
      { seq: 1, speaker: 'A', textEn: "Morning! You're in early today.", textVi: 'Chào buổi sáng! Hôm nay anh đến sớm thế.', startMs: 0, endMs: 2600 },
      { seq: 2, speaker: 'B', textEn: 'Yeah, the traffic was actually okay for once.', textVi: 'Ừ, hôm nay đường đi lại bất ngờ thoáng.', startMs: 2750, endMs: 6100 },
    ],
    ...overrides,
  };
}

function issueFields(body: unknown): string[] {
  return validateEpisodeBody(body).issues.map((issue) => issue.field);
}

describe('validateEpisodeBody', () => {
  it('chấp nhận payload hợp lệ và chuẩn hoá dữ liệu', () => {
    const result = validateEpisodeBody(validBody());

    expect(result.issues).toEqual([]);
    expect(result.episode).not.toBeNull();
    expect(result.episode?.slug).toBe('office-small-talk-01');
    expect(result.episode?.lines).toHaveLength(2);
    expect(result.episode?.lines[1]).toMatchObject({ seq: 2, speaker: 'B', startMs: 2750, endMs: 6100 });
  });

  it('mặc định level A2-B1 và audioBytes null khi thiếu', () => {
    const body = validBody({ level: undefined, audioBytes: undefined });
    const result = validateEpisodeBody(body);

    expect(result.issues).toEqual([]);
    expect(result.episode?.level).toBe('A2-B1');
    expect(result.episode?.audioBytes).toBeNull();
  });

  it('từ chối payload không phải object', () => {
    expect(issueFields(null)).toContain('body');
    expect(issueFields('abc')).toContain('body');
  });

  it('từ chối slug sai định dạng', () => {
    for (const slug of ['Office Small Talk', 'a', 'ab', 'office_small_talk', '-office-talk']) {
      expect(issueFields(validBody({ slug }))).toContain('slug');
    }
  });

  it('từ chối audioUrl không phải https', () => {
    expect(issueFields(validBody({ audioUrl: 'http://example.com/a.mp3' }))).toContain('audioUrl');
    expect(issueFields(validBody({ audioUrl: `https://example.com/${'a'.repeat(500)}.mp3` }))).toContain('audioUrl');
  });

  it('từ chối câu thiếu textEn hoặc textVi', () => {
    const noEn = validBody({
      lines: [{ seq: 1, speaker: 'A', textEn: '   ', textVi: 'Xin chào.', startMs: 0, endMs: 2000 }],
    });
    const noVi = validBody({
      lines: [{ seq: 1, speaker: 'A', textEn: 'Hello.', textVi: '', startMs: 0, endMs: 2000 }],
    });

    expect(issueFields(noEn)).toContain('lines[0].textEn');
    expect(issueFields(noVi)).toContain('lines[0].textVi');
  });

  it('từ chối khi endMs không lớn hơn startMs', () => {
    const body = validBody({
      lines: [{ seq: 1, speaker: 'A', textEn: 'Hello.', textVi: 'Xin chào.', startMs: 3000, endMs: 3000 }],
    });
    expect(issueFields(body)).toContain('lines[0].timing');
  });

  it('từ chối câu chồng lên câu trước quá 250ms', () => {
    const body = validBody({
      lines: [
        { seq: 1, speaker: 'A', textEn: 'One.', textVi: 'Một.', startMs: 0, endMs: 3000 },
        { seq: 2, speaker: 'B', textEn: 'Two.', textVi: 'Hai.', startMs: 2500, endMs: 5000 },
      ],
    });
    expect(issueFields(body)).toContain('lines[1].startMs');
  });

  it('cho phép chồng lấn nhỏ trong dung sai 250ms', () => {
    const body = validBody({
      lines: [
        { seq: 1, speaker: 'A', textEn: 'One.', textVi: 'Một.', startMs: 0, endMs: 3000 },
        { seq: 2, speaker: 'B', textEn: 'Two.', textVi: 'Hai.', startMs: 2900, endMs: 5000 },
      ],
    });
    expect(validateEpisodeBody(body).issues).toEqual([]);
  });

  it('từ chối durationMs vượt 60 phút', () => {
    const body = validBody({ durationMs: 60 * 60 * 1000 + 1 });
    expect(issueFields(body)).toContain('durationMs');
  });

  it('từ chối seq không tăng dần', () => {
    const body = validBody({
      lines: [
        { seq: 2, speaker: 'A', textEn: 'One.', textVi: 'Một.', startMs: 0, endMs: 2000 },
        { seq: 1, speaker: 'B', textEn: 'Two.', textVi: 'Hai.', startMs: 2000, endMs: 4000 },
        { seq: 2, speaker: 'A', textEn: 'Three.', textVi: 'Ba.', startMs: 4000, endMs: 6000 },
      ],
    });
    const fields = issueFields(body);
    expect(fields).toContain('lines[1].seq');
    expect(fields).toContain('lines[2].seq');
  });

  it('từ chối speaker ngoài A/B và danh sách câu rỗng', () => {
    expect(issueFields(validBody({ lines: [{ seq: 1, speaker: 'C', textEn: 'Hi.', textVi: 'Chào.', startMs: 0, endMs: 1000 }] })))
      .toContain('lines[0].speaker');
    expect(issueFields(validBody({ lines: [] }))).toContain('lines');
  });

  it('nhận topicId hợp lệ (số hoặc chuỗi số) và mặc định null khi thiếu', () => {
    expect(validateEpisodeBody(validBody({ topicId: 15 })).episode?.topicId).toBe(15);
    expect(validateEpisodeBody(validBody({ topicId: '15' })).episode?.topicId).toBe(15);
    expect(validateEpisodeBody(validBody()).episode?.topicId).toBeNull();
    expect(validateEpisodeBody(validBody({ topicId: null })).episode?.topicId).toBeNull();
  });

  it('từ chối topicId không phải số nguyên dương', () => {
    for (const topicId of [0, -3, 'abc', 1.5]) {
      expect(issueFields(validBody({ topicId }))).toContain('topicId');
    }
  });

  it('từ chối câu vượt quá thời lượng audio', () => {
    const body = validBody({
      durationMs: 5000,
      lines: [{ seq: 1, speaker: 'A', textEn: 'Hello.', textVi: 'Xin chào.', startMs: 0, endMs: 7000 }],
    });
    expect(issueFields(body)).toContain('lines[0].endMs');
  });
});
