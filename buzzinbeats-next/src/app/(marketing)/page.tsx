import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/data/current-user";
import LandingPage from "./landing/page";

export default async function HomePage() {
  if (await getCurrentUser()) redirect("/dashboard");

  return <LandingPage />;
}
