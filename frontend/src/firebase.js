import { initializeApp } from "firebase/app";
import { getAuth, GoogleAuthProvider } from "firebase/auth";

const firebaseConfig = {
    apiKey: "AIzaSyBJOVkjQZxtt_ZTslNCHOnm88pOa2181e0",
    authDomain: "criczone-web.firebaseapp.com",
    projectId: "criczone-web",
    storageBucket: "criczone-web.firebasestorage.app",
    messagingSenderId: "914667413386",
    appId: "1:914667413386:web:38f0be979d224e4a50b273"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export { auth, googleProvider };
