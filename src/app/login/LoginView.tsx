'use client';

import { Loader2 } from 'lucide-react';
import { Suspense } from 'react';
import { LoginForm } from '@/components/auth/LoginForm';

export function LoginView() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-background">
          <Loader2 className="h-8 w-8 animate-spin text-foreground" />
        </div>
      }
    >
      <LoginForm />
    </Suspense>
  );
}
