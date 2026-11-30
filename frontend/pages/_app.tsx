import "@/styles/globals.css";
import { AppProps } from "next/app";
import { Amplify } from "aws-amplify";
import Authenticator from "@/components/authenticator";
import { ThemeProvider } from "@/components/themeContext";

Amplify.configure({
  Auth: {
    Cognito: {
      userPoolId: process.env.NEXT_PUBLIC_USER_POOL_ID || "",
      userPoolClientId: process.env.NEXT_PUBLIC_USER_POOL_CLIENT_ID || "",
    },
  },
});

function App({ Component, pageProps }: AppProps) {
  return (
    <ThemeProvider>
      <Authenticator>
        <Component {...pageProps} />
      </Authenticator>
    </ThemeProvider>
  );
}

export default App;
