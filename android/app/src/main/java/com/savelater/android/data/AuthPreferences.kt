package com.savelater.android.data

import android.content.Context
import android.content.SharedPreferences
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey

interface AuthSessionProvider {
    val isSignedIn: Boolean
    var serverUrl: String
    val userId: String?
    val userEmail: String?
    val pairedServerUrl: String?
    fun activeBinding(): AccountBinding?
}

/**
 * Stores ONLY the MindSpace server URL, account identity, and revocable
 * MindSpace device bearer token. Google OAuth secrets and refresh tokens are
 * never stored on or shipped in the Android app.
 */
class AuthPreferences(context: Context) : AuthSessionProvider {
    private val prefs: SharedPreferences = createPrefs(context)

    private fun createPrefs(context: Context): SharedPreferences {
        return try {
            val masterKey = MasterKey.Builder(context)
                .setKeyScheme(MasterKey.KeyScheme.AES256_GCM)
                .build()
            EncryptedSharedPreferences.create(
                context,
                "savelater_secure_auth",
                masterKey,
                EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
                EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM
            )
        } catch (_: Exception) {
            context.getSharedPreferences("savelater_auth_fallback", Context.MODE_PRIVATE)
        }
    }

    override var serverUrl: String
        get() = prefs.getString(KEY_SERVER_URL, DEFAULT_SERVER_URL) ?: DEFAULT_SERVER_URL
        set(value) {
            val normalized = normalizeServerUrl(value) ?: DEFAULT_SERVER_URL
            prefs.edit().putString(KEY_SERVER_URL, normalized).apply()
        }

    var deviceToken: String?
        get() = prefs.getString(KEY_DEVICE_TOKEN, null)
        set(value) {
            prefs.edit().putString(KEY_DEVICE_TOKEN, value).apply()
        }

    override var userId: String?
        get() = prefs.getString(KEY_USER_ID, null)
        set(value) {
            prefs.edit().putString(KEY_USER_ID, value).apply()
        }

    override var userEmail: String?
        get() = prefs.getString(KEY_USER_EMAIL, null)
        set(value) {
            prefs.edit().putString(KEY_USER_EMAIL, value).apply()
        }

    var userName: String?
        get() = prefs.getString(KEY_USER_NAME, null)
        set(value) {
            prefs.edit().putString(KEY_USER_NAME, value).apply()
        }

    override var pairedServerUrl: String?
        get() = prefs.getString(KEY_PAIRED_SERVER_URL, null)
        set(value) {
            prefs.edit().putString(KEY_PAIRED_SERVER_URL, normalizeServerUrl(value)).apply()
        }

    var pendingPkceVerifier: String?
        get() = prefs.getString(KEY_PKCE_VERIFIER, null)
        set(value) {
            prefs.edit().putString(KEY_PKCE_VERIFIER, value).apply()
        }

    override val isSignedIn: Boolean
        get() = activeBinding() != null

    /**
     * Returns a binding ONLY if paired credentials exist AND the currently selected
     * serverUrl matches the backend the token was issued by. Changing backend URL
     * automatically prevents cross-backend token or queue leakage.
     */
    override fun activeBinding(): AccountBinding? {
        val token = deviceToken?.takeIf { it.isNotBlank() } ?: return null
        val uid = userId?.takeIf { it.isNotBlank() } ?: return null
        val email = userEmail?.takeIf { it.isNotBlank() } ?: return null
        val paired = normalizeServerUrl(pairedServerUrl) ?: return null
        val current = normalizeServerUrl(serverUrl) ?: return null
        if (paired != current) return null
        return AccountBinding(
            userId = uid,
            userEmail = email,
            serverUrl = paired,
            deviceToken = token
        )
    }

    fun savePairedAccount(
        serverUrl: String,
        token: String,
        userId: String,
        email: String,
        name: String
    ) {
        val normalized = normalizeServerUrl(serverUrl) ?: DEFAULT_SERVER_URL
        prefs.edit()
            .putString(KEY_SERVER_URL, normalized)
            .putString(KEY_PAIRED_SERVER_URL, normalized)
            .putString(KEY_DEVICE_TOKEN, token)
            .putString(KEY_USER_ID, userId)
            .putString(KEY_USER_EMAIL, email)
            .putString(KEY_USER_NAME, name)
            .remove(KEY_PKCE_VERIFIER)
            .apply()
    }

    fun signOut() {
        prefs.edit()
            .remove(KEY_DEVICE_TOKEN)
            .remove(KEY_USER_ID)
            .remove(KEY_USER_EMAIL)
            .remove(KEY_USER_NAME)
            .remove(KEY_PAIRED_SERVER_URL)
            .remove(KEY_PKCE_VERIFIER)
            .apply()
    }

    companion object {
        const val DEFAULT_SERVER_URL = "http://10.0.2.2:3000"
        private const val KEY_SERVER_URL = "server_url"
        private const val KEY_PAIRED_SERVER_URL = "paired_server_url"
        private const val KEY_DEVICE_TOKEN = "device_token"
        private const val KEY_USER_ID = "user_id"
        private const val KEY_USER_EMAIL = "user_email"
        private const val KEY_USER_NAME = "user_name"
        private const val KEY_PKCE_VERIFIER = "pkce_verifier"
    }
}
