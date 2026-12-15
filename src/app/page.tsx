import { LetterlineApp } from "@/components/letterline-app";
import { getLocalDateString } from "@/engine/generator";
import { getServerSession } from "@/lib/auth/server";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const session = await getServerSession();
  const initialDateStr = getLocalDateString(new Date());

  return (
    <LetterlineApp
      initialDateStr={initialDateStr}
      sessionUser={
        session
          ? {
              id: session.user.id,
              email: session.user.email,
              name: session.user.name,
            }
          : null
      }
    />
  );
}
