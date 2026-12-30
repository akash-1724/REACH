package org.reach.mobile.network

import android.content.Context
import android.util.AtomicFile
import android.util.Base64
import com.google.crypto.tink.Aead
import com.google.crypto.tink.KeysetHandle
import com.google.crypto.tink.TinkJsonProtoKeysetFormat
import com.google.crypto.tink.aead.AeadConfig
import com.google.crypto.tink.aead.PredefinedAeadParameters
import com.google.crypto.tink.integration.android.AndroidKeystoreKmsClient
import okhttp3.Cookie
import okhttp3.HttpUrl
import org.json.JSONObject
import java.io.File
import java.io.FileNotFoundException
import java.io.IOException
import java.security.KeyStore

internal class EncryptedSessionStore(
    context: Context,
    private val endpoint: HttpUrl,
    name: String = "reach-auth",
) : SessionStore {
    private val file = AtomicFile(File(context.noBackupFilesDir, "$name.json"))
    private val alias = "$name-master"
    private val keyUri = "android-keystore://$alias"
    private val keysetContext = "reach-session-keyset-v1:$endpoint".encodeToByteArray()
    private val recordContext = "reach-session-record-v1:$endpoint".encodeToByteArray()

    init {
        AeadConfig.register()
    }

    @Synchronized
    override fun load(): ResumableSession? {
        val envelope = readEnvelope() ?: return null
        val keyset = unwrap(envelope)
        val payload = JSONObject(
            primitive(keyset).decrypt(
                Base64.decode(envelope.getString("record"), Base64.NO_WRAP),
                recordContext,
            ).decodeToString(),
        )
        val cookie = Cookie.parse(endpoint, payload.getString("cookie"))
            ?: throw IOException("Invalid stored session")
        return ResumableSession(cookie, payload.getBoolean("logout_pending"))
    }

    @Synchronized
    override fun save(session: ResumableSession) {
        val prior = readEnvelope()
        val keyset = prior?.let(::unwrap) ?: KeysetHandle.generateNew(PredefinedAeadParameters.AES256_GCM)
        val wrappedKeyset = prior?.getString("keyset") ?: TinkJsonProtoKeysetFormat.serializeEncryptedKeyset(
            keyset,
            AndroidKeystoreKmsClient.getOrGenerateNewAeadKey(keyUri),
            keysetContext,
        )
        val payload = JSONObject()
            .put("cookie", session.cookie.toString())
            .put("logout_pending", session.logoutPending)
        val encrypted = primitive(keyset).encrypt(payload.toString().encodeToByteArray(), recordContext)
        val envelope = JSONObject()
            .put("format", 1)
            .put("keyset", wrappedKeyset)
            .put("record", Base64.encodeToString(encrypted, Base64.NO_WRAP))
        val output = file.startWrite()
        try {
            output.write(envelope.toString().encodeToByteArray())
            output.fd.sync()
            file.finishWrite(output)
        } catch (failure: Exception) {
            file.failWrite(output)
            throw failure
        }
        // Some Android versions report an atomic rename failure only in logcat.
        check(readEnvelope()?.getString("record") == envelope.getString("record")) {
            "Could not persist protected session state"
        }
    }

    @Synchronized
    override fun invalidate() {
        try {
            KeyStore.getInstance("AndroidKeyStore").apply {
                load(null)
                deleteEntry(alias)
            }
        } finally {
            file.delete()
        }
    }

    private fun readEnvelope(): JSONObject? = try {
        JSONObject(file.openRead().use { it.readBytes().decodeToString() }).also {
            if (it.getInt("format") != 1) throw IOException("Unknown session format")
        }
    } catch (failure: FileNotFoundException) {
        if (file.baseFile.exists()) throw failure
        null
    }

    private fun unwrap(envelope: JSONObject): KeysetHandle =
        TinkJsonProtoKeysetFormat.parseEncryptedKeyset(
            envelope.getString("keyset"),
            AndroidKeystoreKmsClient().getAead(keyUri),
            keysetContext,
        )

    private fun primitive(keyset: KeysetHandle): Aead = keyset.getPrimitive(Aead::class.java)
}
