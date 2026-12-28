import { signOut, AuthUser } from "aws-amplify/auth";
import { Dispatch, SetStateAction } from "react";

interface AuthInfoProps {
  user: AuthUser;
  setUser: Dispatch<SetStateAction<AuthUser | null>>;
}

const AuthInfo = (props: AuthInfoProps) => {
  const { user, setUser } = props;
  const loginId = user.signInDetails?.loginId ?? "";
  const signOutUser = async () => {
    try {
      await signOut();
      console.log("User signed out");
      setUser(null);
    } catch (error) {
      console.error("Error signing out", error);
    }
  };

  return (
    <button
      type="button"
      title={`Signed in as ${loginId}`}
      aria-label={`Signed in as ${loginId}. Sign out`}
      className="h-9.5 flex items-center gap-2 pl-1 pr-3 border border-line rounded-full bg-surface text-base sm:text-[13px] cursor-pointer hover:border-line-strong"
      onClick={() => signOutUser()}
    >
      <span className="size-7.5 flex items-center justify-center rounded-full bg-accent text-white text-xs font-semibold uppercase">
        {loginId.charAt(0)}
      </span>
      Sign out
    </button>
  );
};

export default AuthInfo;
