import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function POST() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  // Göreli Location: tarayıcı bunu isteğin kendi origin'ine göre çözer.
  // `new URL("/login", request.url)` kullanılamaz; ters proxy arkasında
  // request.url sunucunun iç adresini (http://localhost:3000) verir ve
  // kullanıcı çıkışta localhost'a atılır.
  return new NextResponse(null, { status: 303, headers: { Location: "/login" } });
}
