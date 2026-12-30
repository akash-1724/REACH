import org.jetbrains.kotlin.gradle.dsl.JvmTarget
import java.net.URI

plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.compose.compiler)
    alias(libs.plugins.ksp)
}

val debugApiPort = providers.gradleProperty("reachApiPort").orElse("8000").get()
require(debugApiPort.toIntOrNull() in 1..65535) { "reachApiPort must be between 1 and 65535" }
val debugOrigin = providers.gradleProperty("reachBrowserOrigin")
    .orElse("http://127.0.0.1:$debugApiPort").get()
val origin = URI(debugOrigin)
require(
    origin.scheme in setOf("http", "https") &&
        origin.host in setOf("127.0.0.1", "localhost") &&
        origin.userInfo == null && (origin.port == -1 || origin.port in 1..65535) &&
        debugOrigin == "${origin.scheme}://${origin.rawAuthority}",
) { "reachBrowserOrigin must be an exact HTTP(S) loopback Origin" }

android {
    namespace = "org.reach.mobile"
    compileSdk {
        version = release(37) {
            minorApiLevel = 1
        }
    }

    defaultConfig {
        applicationId = "org.reach.mobile"
        minSdk = 26
        targetSdk = 37
        versionCode = 1
        versionName = "0.1.0"
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
        buildConfigField("String", "API_URL", "\"\"")
        buildConfigField("String", "BROWSER_ORIGIN", "\"\"")
    }

    buildTypes {
        debug {
            applicationIdSuffix = ".debug"
            buildConfigField("String", "API_URL", "\"http://127.0.0.1:$debugApiPort/\"")
            buildConfigField("String", "BROWSER_ORIGIN", "\"$debugOrigin\"")
        }
    }

    buildFeatures {
        compose = true
        buildConfig = true
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

kotlin {
    compilerOptions {
        jvmTarget.set(JvmTarget.JVM_17)
    }
}

ksp {
    arg("room.schemaLocation", "$projectDir/schemas")
}

dependencies {
    implementation(platform(libs.compose.bom))
    implementation(libs.activity.compose)
    implementation(libs.compose.material3)
    implementation(libs.lifecycle.viewmodel.compose)
    implementation(libs.lifecycle.runtime.compose)
    implementation(libs.navigation.compose)
    implementation(libs.coroutines.android)
    implementation(libs.retrofitCore)
    implementation(libs.retrofitGson)
    implementation(libs.okhttpCore)
    implementation(libs.datastore.preferences)
    implementation(libs.core.splashscreen)
    debugImplementation(libs.tink.android)
    implementation(libs.room.runtime)
    ksp(libs.room.compiler)

    testImplementation(libs.junit)
    testImplementation(libs.mockWebServer)
    testImplementation(libs.coroutines.test)
    androidTestImplementation(platform(libs.compose.bom))
    androidTestImplementation(libs.compose.test)
    androidTestImplementation(libs.androidx.junit)
    androidTestImplementation(libs.androidx.runner)
    debugImplementation(libs.compose.test.manifest)
}
