import { Redirect } from "expo-router";
import { useContext } from "react";
import { SignedInContext } from "../utils/authSession";

// routes users to the appropriate starting screen
export default function Index() {
  const signedIn = useContext(SignedInContext);
  return <Redirect href={signedIn ? "/chats" : "/welcome"} />;
}
