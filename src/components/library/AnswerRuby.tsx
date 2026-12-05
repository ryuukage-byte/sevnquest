// Jawaban benar Bank Soal dengan kanji + furigana, supaya pengguna melihat "oh, yang ini cara bacanya".
// Soal tebak-kanji memakai bacaan per kanji yang diverifikasi ke kunci; jawaban lain memakai furigana kamus.

import React from 'react';
import { answerRuby, type UnifiedQuestionItem } from '../../data/questionLibrary';
import { RubyText, RUBY_RT_CLASS } from '../learning/RubyText';

type AnswerRubyQuestion = Pick<UnifiedQuestionItem, 'subCategory' | 'targetWord' | 'options' | 'correctIndex'> & { prompt?: string };

const stripMarks = (s: string) => s.replace(/@@/g, '');

interface AnswerRubyProps {
  question: AnswerRubyQuestion;
  className?: string;
}

export const AnswerRuby: React.FC<AnswerRubyProps> = ({ question, className = '' }) => {
  const parts = answerRuby(question);
  if (!parts) return <RubyText text={stripMarks(question.options[question.correctIndex] ?? '')} className={className} />;
  return (
    <span className={`ruby-text font-jp leading-relaxed whitespace-nowrap ${className}`} lang="ja">
      {parts.map((p, i) =>
        p.reading ? (
          <ruby key={i} className="ruby-word">
            {p.text}
            <rp>(</rp>
            <rt className={RUBY_RT_CLASS}>{p.reading}</rt>
            <rp>)</rp>
          </ruby>
        ) : (
          <span key={i}>{p.text}</span>
        ),
      )}
    </span>
  );
};

/**
 * Teks kunci jawaban: soal baca kanji menampilkan kana pilihan lebih dulu, lalu bentuk kanji + furigana-nya
 * (あせっても → 焦っても); jawaban lain langsung tampil dengan furigana.
 */
export const AnswerKeyText: React.FC<AnswerRubyProps> = ({ question, className = 'text-sm' }) => {
  const showsKanjiForm = question.subCategory === 'kanji_reading' && Boolean(question.targetWord) && answerRuby(question) !== undefined;
  if (!showsKanjiForm) return <AnswerRuby question={question} className={className} />;
  return (
    <span>
      <span className="font-jp">{stripMarks(question.options[question.correctIndex] ?? '')}</span>
      <span className="text-text-muted"> = </span>
      <AnswerRuby question={question} className={className} />
    </span>
  );
};
