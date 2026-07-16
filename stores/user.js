import { ref } from "vue";
import { defineStore } from "pinia";
import persistedstateConfig from "./options/persistedstateConfig.js";

export const useUserStore = defineStore(
  "user",
  () => {
    // ========== state ==========
    const userInfo = ref({});
    const token = ref("");
    const isLogin = ref(false);

    // ========== actions ==========
    const setUserInfo = (info = {}, loginState = false) => {
      userInfo.value = info || {};
      isLogin.value = Boolean(loginState);
      if (!loginState) {
        token.value = "";
      }
    };

    const setToken = (t) => {
      token.value = t || "";
      isLogin.value = Boolean(token.value);
    };

    const loginSuccess = (result = {}) => {
      userInfo.value = result.userInfo || {};
      token.value = result.token || "";
      isLogin.value = Boolean(token.value);
    };

    const logout = () => {
      userInfo.value = {};
      token.value = "";
      isLogin.value = false;
    };

    return {
      userInfo,
      token,
      isLogin,
      setUserInfo,
      setToken,
      loginSuccess,
      logout,
    };
  },
  {
    persist: {
      ...persistedstateConfig,
      pick: ["userInfo", "token", "isLogin"],
    },
  },
);
