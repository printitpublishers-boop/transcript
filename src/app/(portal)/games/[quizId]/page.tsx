import { notFound } from "next/navigation";
import { requireSession } from "@/lib/auth";
import { QuizPlayer, type QuizQuestion } from "@/components/QuizPlayer";

export default async function QuizPage({ params }: { params: Promise<{ quizId: string }> }) {
  const { session, db } = await requireSession();
  const { quizId } = await params;
  const quiz = await db.quiz.findUnique({ where: { id: quizId } });
  if (!quiz) notFound();
  const questions: QuizQuestion[] = JSON.parse(quiz.questionsJson);
  const studentId = session.studentId;

  async function recordAttempt(score: number, total: number) {
    "use server";
    if (!studentId) return;
    const { db } = await requireSession();
    await (db as any).quizAttempt.create({ data: { quizId, studentId, score, total } });
  }

  return (
    <div>
      <h1>Quiz</h1>
      <p className="sub">{studentId ? "Your score will be saved to your profile." : "Playing as staff — scores are not recorded."}</p>
      <QuizPlayer title={quiz.title} questions={questions} finishAction={recordAttempt} />
    </div>
  );
}
