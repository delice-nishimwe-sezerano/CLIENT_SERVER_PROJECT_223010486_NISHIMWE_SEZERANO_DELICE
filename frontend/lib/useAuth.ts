"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "./supabase";

const ADMIN_EMAIL = "n.delice5+staff2@gmail.com";

export function useRequireAuth() {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [email, setEmail] = useState("");
  const [userId, setUserId] = useState("");
  const [isAdmin, setIsAdmin] = useState(false);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      if (!data.session) {
        router.replace("/login");
      } else {
        const userEmail = data.session.user.email ?? "";
        setEmail(userEmail);
        setUserId(data.session.user.id);
        setIsAdmin(userEmail.toLowerCase() === ADMIN_EMAIL);
        setReady(true);
      }
    });
  }, [router]);

  return { ready, email, userId, isAdmin };
}