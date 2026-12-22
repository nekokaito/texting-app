import { Redirect } from "expo-router";
import { useContext } from "react";
import { SignedInContext } from "../utils/authSession";

export default function Index() {
  const signedIn = useContext(SignedInContext);
  return <Redirect href={signedIn ? "/chats" : "/welcome"} />;
}
