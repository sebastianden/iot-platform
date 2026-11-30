import { FormEvent, ReactNode, useEffect, useState } from "react";
import { Hub } from "aws-amplify/utils";
import {
  autoSignIn,
  confirmResetPassword,
  confirmSignIn,
  confirmSignUp,
  getCurrentUser,
  resendSignUpCode,
  resetPassword,
  signIn,
  signUp,
} from "aws-amplify/auth";

type View =
  | "signIn"
  | "signUp"
  | "confirmSignUp"
  | "forgotPassword"
  | "confirmResetPassword"
  | "newPassword";

const inputClass =
  "p-2 border-2 border-gray-200 dark:border-gray-500 rounded-xl dark:bg-black focus:outline-none focus:border-gray-500 dark:focus:border-gray-300";

const Field = ({
  label,
  ...props
}: { label: string } & React.InputHTMLAttributes<HTMLInputElement>) => (
  <label className="flex flex-col gap-1 text-gray-500">
    {label}
    <input className={inputClass} required {...props} />
  </label>
);

const SubmitButton = ({
  busy,
  children,
}: {
  busy: boolean;
  children: ReactNode;
}) => (
  <button
    type="submit"
    disabled={busy}
    className="mt-2 py-3 px-4 rounded-xl font-medium text-white bg-gray-700 hover:bg-gray-800 dark:bg-gray-500 dark:hover:bg-gray-400 disabled:opacity-50"
  >
    {busy ? "Please wait..." : children}
  </button>
);

const LinkButton = ({
  onClick,
  children,
}: {
  onClick: () => void;
  children: ReactNode;
}) => (
  <button
    type="button"
    onClick={onClick}
    className="text-sm text-gray-700 hover:text-gray-900 dark:text-gray-400 dark:hover:text-gray-200"
  >
    {children}
  </button>
);

const Tab = ({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
}) => (
  <button
    type="button"
    onClick={onClick}
    className={`grow pb-2 border-b-2 font-medium ${
      active
        ? "border-gray-700 dark:border-gray-300"
        : "border-transparent text-gray-500"
    }`}
  >
    {children}
  </button>
);

const getPasswords = (form: FormData) => {
  const password = String(form.get("password"));
  if (password !== form.get("confirmPassword")) {
    throw new Error("Passwords do not match");
  }
  return password;
};

const AuthForms = () => {
  const [view, setView] = useState<View>("signIn");
  const [email, setEmail] = useState("");
  // Kept so we can sign in right after confirming an unconfirmed account
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const go = (next: View, message: string | null = null) => {
    setView(next);
    setError(null);
    setInfo(message);
  };

  const submit =
    (action: (form: FormData) => Promise<void>) =>
    async (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      setError(null);
      setBusy(true);
      try {
        await action(form);
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setBusy(false);
      }
    };

  // On "DONE", the Hub "signedIn" event makes the Authenticator render the app
  const handleSignInStep = async (signInStep: string) => {
    switch (signInStep) {
      case "DONE":
        return;
      case "CONFIRM_SIGN_UP":
        await resendSignUpCode({ username: email });
        go("confirmSignUp", "Your account isn't confirmed yet. We've emailed you a code.");
        return;
      case "RESET_PASSWORD":
        await resetPassword({ username: email });
        go("confirmResetPassword", "You need to reset your password. We've emailed you a code.");
        return;
      case "CONFIRM_SIGN_IN_WITH_NEW_PASSWORD_REQUIRED":
        go("newPassword");
        return;
      default:
        throw new Error(`Unsupported sign-in step: ${signInStep}`);
    }
  };

  const emailField = (
    <Field
      label="Email"
      name="email"
      type="email"
      autoComplete="username"
      value={email}
      onChange={(e) => setEmail(e.target.value)}
    />
  );

  const forms: Record<View, ReactNode> = {
    signIn: (
      <form
        className="flex flex-col gap-4"
        onSubmit={submit(async (form) => {
          const pw = String(form.get("password"));
          setPassword(pw);
          const { nextStep } = await signIn({ username: email, password: pw });
          await handleSignInStep(nextStep.signInStep);
        })}
      >
        {emailField}
        <Field label="Password" name="password" type="password" autoComplete="current-password" />
        <SubmitButton busy={busy}>Sign in</SubmitButton>
        <LinkButton onClick={() => go("forgotPassword")}>Forgot your password?</LinkButton>
      </form>
    ),
    signUp: (
      <form
        className="flex flex-col gap-4"
        onSubmit={submit(async (form) => {
          const pw = getPasswords(form);
          setPassword(pw);
          const { nextStep } = await signUp({
            username: email,
            password: pw,
            options: { userAttributes: { email }, autoSignIn: true },
          });
          if (nextStep.signUpStep === "CONFIRM_SIGN_UP") {
            go("confirmSignUp", `We've emailed a code to ${nextStep.codeDeliveryDetails.destination}.`);
          } else if (nextStep.signUpStep === "COMPLETE_AUTO_SIGN_IN") {
            await autoSignIn();
          } else {
            go("signIn", "Account created. Please sign in.");
          }
        })}
      >
        {emailField}
        <Field label="Password" name="password" type="password" autoComplete="new-password" />
        <Field label="Confirm password" name="confirmPassword" type="password" autoComplete="new-password" />
        <SubmitButton busy={busy}>Create account</SubmitButton>
      </form>
    ),
    confirmSignUp: (
      <form
        className="flex flex-col gap-4"
        onSubmit={submit(async (form) => {
          const { nextStep } = await confirmSignUp({
            username: email,
            confirmationCode: String(form.get("code")),
          });
          if (nextStep.signUpStep === "COMPLETE_AUTO_SIGN_IN") {
            await autoSignIn();
          } else if (password) {
            const result = await signIn({ username: email, password });
            await handleSignInStep(result.nextStep.signInStep);
          } else {
            go("signIn", "Account confirmed. Please sign in.");
          }
        })}
      >
        <h2 className="text-xl font-bold">Confirm your account</h2>
        <Field label="Confirmation code" name="code" inputMode="numeric" autoComplete="one-time-code" />
        <SubmitButton busy={busy}>Confirm</SubmitButton>
        <LinkButton
          onClick={async () => {
            try {
              await resendSignUpCode({ username: email });
              go("confirmSignUp", "We've emailed you a new code.");
            } catch (err) {
              setError(err instanceof Error ? err.message : String(err));
            }
          }}
        >
          Resend code
        </LinkButton>
        <LinkButton onClick={() => go("signIn")}>Back to sign in</LinkButton>
      </form>
    ),
    forgotPassword: (
      <form
        className="flex flex-col gap-4"
        onSubmit={submit(async () => {
          const { nextStep } = await resetPassword({ username: email });
          go(
            "confirmResetPassword",
            `We've emailed a code to ${nextStep.codeDeliveryDetails.destination}.`
          );
        })}
      >
        <h2 className="text-xl font-bold">Reset your password</h2>
        {emailField}
        <SubmitButton busy={busy}>Send code</SubmitButton>
        <LinkButton onClick={() => go("signIn")}>Back to sign in</LinkButton>
      </form>
    ),
    confirmResetPassword: (
      <form
        className="flex flex-col gap-4"
        onSubmit={submit(async (form) => {
          await confirmResetPassword({
            username: email,
            confirmationCode: String(form.get("code")),
            newPassword: getPasswords(form),
          });
          go("signIn", "Your password has been reset. Please sign in.");
        })}
      >
        <h2 className="text-xl font-bold">Reset your password</h2>
        <Field label="Code" name="code" inputMode="numeric" autoComplete="one-time-code" />
        <Field label="New password" name="password" type="password" autoComplete="new-password" />
        <Field label="Confirm password" name="confirmPassword" type="password" autoComplete="new-password" />
        <SubmitButton busy={busy}>Reset password</SubmitButton>
        <LinkButton onClick={() => go("signIn")}>Back to sign in</LinkButton>
      </form>
    ),
    newPassword: (
      <form
        className="flex flex-col gap-4"
        onSubmit={submit(async (form) => {
          const { nextStep } = await confirmSignIn({
            challengeResponse: getPasswords(form),
          });
          await handleSignInStep(nextStep.signInStep);
        })}
      >
        <h2 className="text-xl font-bold">Choose a new password</h2>
        <Field label="New password" name="password" type="password" autoComplete="new-password" />
        <Field label="Confirm password" name="confirmPassword" type="password" autoComplete="new-password" />
        <SubmitButton busy={busy}>Change password</SubmitButton>
        <LinkButton onClick={() => go("signIn")}>Back to sign in</LinkButton>
      </form>
    ),
  };

  return (
    <div className="card mx-auto mt-16 max-w-md flex flex-col gap-4">
      {(view === "signIn" || view === "signUp") && (
        <div className="flex">
          <Tab active={view === "signIn"} onClick={() => go("signIn")}>
            Sign In
          </Tab>
          <Tab active={view === "signUp"} onClick={() => go("signUp")}>
            Create Account
          </Tab>
        </div>
      )}
      {info && <p className="text-gray-500">{info}</p>}
      {error && (
        <p role="alert" className="text-red-600 dark:text-red-500">
          {error}
        </p>
      )}
      {forms[view]}
    </div>
  );
};

const Authenticator = ({ children }: { children: ReactNode }) => {
  const [status, setStatus] = useState<"loading" | "signedIn" | "signedOut">(
    "loading"
  );

  useEffect(() => {
    getCurrentUser().then(
      () => setStatus("signedIn"),
      () => setStatus("signedOut")
    );
    return Hub.listen("auth", ({ payload }) => {
      if (payload.event === "signedIn") setStatus("signedIn");
      if (payload.event === "signedOut") setStatus("signedOut");
    });
  }, []);

  if (status === "loading") return null;
  if (status === "signedIn") return children;
  return (
    <div className="p-4">
      <AuthForms />
    </div>
  );
};

export default Authenticator;
