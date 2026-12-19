import org.jetbrains.kotlin.gradle.dsl.JvmTarget

plugins {
  id("com.android.library")
  id("org.jetbrains.kotlin.android")
}

android {
  namespace = "com.hatmp.plugins.keepscreenon"
  compileSdk = 36

  defaultConfig {
    minSdk = 24
  }

  compileOptions {
    sourceCompatibility = JavaVersion.VERSION_25
    targetCompatibility = JavaVersion.VERSION_25
  }
}

kotlin {
  compilerOptions {
    jvmTarget = JvmTarget.JVM_25
  }
}

// Supply-chain fixes (Semgrep, 2026-12-05). These libraries are not ours: they are pulled in by the
// Android Gradle Plugin (its lint tool, `androidLintTool`, and the lint checks classpaths), so they
// cannot be bumped from `dependencies {}`. Force patched versions on every configuration of this
// module, then refresh the lock file with `./gradlew :tauri-plugin-keep-screen-on:dependencies --write-locks`.
// Remove an entry once the Android Gradle Plugin ships a version at or above it.
val patchedVersions = mapOf(
  "org.bouncycastle:bcprov-jdk18on" to "1.87",
  "org.bouncycastle:bcpkix-jdk18on" to "1.87",
  "org.bouncycastle:bcutil-jdk18on" to "1.87",
  "com.fasterxml.jackson.core:jackson-core" to "2.23.0",
  "com.fasterxml.jackson.core:jackson-databind" to "2.23.0",
  "com.fasterxml.jackson.datatype:jackson-datatype-json-org" to "2.23.0",
  "com.fasterxml.jackson:jackson-bom" to "2.23.0",
  "commons-codec:commons-codec" to "1.23.0",
  "com.google.guava:guava" to "33.8.0-jre",
  "org.apache.commons:commons-lang3" to "3.22.0",
  "org.apache.httpcomponents:httpclient" to "4.5.14",
)

configurations.configureEach {
  resolutionStrategy.eachDependency {
    patchedVersions["${requested.group}:${requested.name}"]?.let { patched ->
      useVersion(patched)
      because("security fix: the version the Android Gradle Plugin brings is vulnerable")
    }
  }
}

dependencies {
  implementation("androidx.core:core-ktx:1.9.0")
  implementation(project(":tauri-android"))
}
