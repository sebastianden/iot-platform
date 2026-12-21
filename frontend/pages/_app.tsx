import "@/styles/globals.css";
import { AppProps } from "next/app";
import { Amplify } from "aws-amplify";
import Authenticator from "@/components/authenticator";
import { ThemeProvider } from "@/components/themeContext";
import { geist, geistMono } from "@/components/fonts";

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
      <div className={`${geist.variable} ${geistMono.variable} font-sans`}>
        <Authenticator>
          <Component {...pageProps} />
        </Authenticator>
      </div>
    </ThemeProvider>
  );
}

export default App;
