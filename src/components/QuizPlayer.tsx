"use client";

import { useState } from "react";

export type QuizQuestion = { q: string; options: string[]; answerIndex: number };

export function QuizPlayer({
  title,
  questions,
  finishAction,
}: {
  title: string;
  questions: QuizQuestion[];
  finishAction?: (score: number, total: number) => Promise<void>;
}) {
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [done, setDone] = useState(false);
  const score = questions.reduce((acc, q, i) => acc + (answers[i] === q.answerIndex ? 1 : 0), 0);

  return (
    <div className="card">
      <h2 style={{ marginTop: 0 }}>{title}</h2>
      {questions.map((q, i) => (
        <div key={i} style={{ marginBottom: 14 }}>
          <p style={{ margin: "0 0 6px", fontWeight: 600 }}>
            {i + 1}. {q.q}
          </p>
          {q.options.map((opt, j) => {
            const chosen = answers[i] === j;
            const correct = done && j === q.answerIndex;
            const wrong = done && chosen && j !== q.answerIndex;
            return (
              <label
                key={j}
                style={{
                  display: "block",
                  padding: "6px 10px",
                  borderRadius: 8,
                  cursor: done ? "default" : "pointer",
                  background: correct ? "#e2f5e9" : wrong ? "#fbe4e2" : chosen ? "#e4ebfb" : "transparent",
                }}
              >
                <input
                  type="radio"
                  name={`q${i}`}
                  disabled={done}
                  checked={chosen}
                  onChange={() => setAnswers({ ...answers, [i]: j })}
                />{" "}
                {opt}
              </label>
            );
          })}
        </div>
      ))}
      {!done ? (
        <button
          onClick={async () => {
            setDone(true);
            if (finishAction) await finishAction(score, questions.length);
          }}
        >
          Submit answers
        </button>
      ) : (
        <p style={{ fontWeight: 700 }}>
          Score: {score}/{questions.length} {score === questions.length ? "🏆 Perfect!" : score >= questions.length / 2 ? "👍 Well done" : "📚 Keep revising"}
        </p>
      )}
    </div>
  );
}
