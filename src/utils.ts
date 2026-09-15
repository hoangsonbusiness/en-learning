import { VocabItem } from './types';

export const checkAnswer = (input: string, correct: string) => {
    const normalize = (str: string) => str.toLowerCase().replace(/[.,?!'"]/g, '').trim();
    return normalize(input) === normalize(correct);
};

export const generateFillBlankData = (vocab: VocabItem[]) => {
    return vocab.map(item => {
        const words = item.english.split(' ');
        if (words.length <= 1) return { sentence: "___", answer: item.english, hint: item.vietnamese };
        
        let targetIdx = 0;
        let maxLength = 0;
        words.forEach((w, idx) => {
            const cleanW = w.replace(/[^a-zA-Z]/g, '');
            if (cleanW.length > maxLength) {
                maxLength = cleanW.length;
                targetIdx = idx;
            }
        });
        
        const rawWord = words[targetIdx];
        const answer = rawWord.replace(/[.,?!"]/g, ''); 
        const sentence = item.english.replace(rawWord, "___");
        
        return { sentence, answer, hint: item.vietnamese };
    });
};

export const generateQuizData = (vocab: VocabItem[]) => {
    return vocab.map((item) => {
        const options = [item.english];
        const others = vocab.filter(v => v.id !== item.id).sort(() => 0.5 - Math.random());
        
        for (let i = 0; i < Math.min(3, others.length); i++) {
            options.push(others[i].english);
        }
        
        const shuffledOptions = options.sort(() => 0.5 - Math.random());
        const correct = shuffledOptions.indexOf(item.english);
        
        return {
            question: `Từ/Cụm từ nào có nghĩa là:\n"${item.vietnamese}"?`,
            options: shuffledOptions,
            correct: correct
        };
    }).sort(() => 0.5 - Math.random());
};
