buildscript {
    repositories {
        google()
        mavenCentral()
    }
    dependencies {
        classpath("com.android.tools.build:gradle:9.5.1")
        classpath("org.jetbrains.kotlin:kotlin-gradle-plugin:2.4.21")
    }
}

// Supply-chain fixes (OSV-Scanner, 2026-12-19). These libraries are not ours: the Android Gradle Plugin
// pulls them in for its lint tool and its lint checks classpaths, so they cannot be bumped from
// `dependencies {}`. Force patched versions on every configuration of every module, then refresh the
// lock files with `./gradlew :app:dependencies --write-locks`. Same list as the keep-screen-on plugin
// (src-tauri/plugins/tauri-plugin-keep-screen-on/android/build.gradle.kts). Remove an entry once the
// Android Gradle Plugin ships a version at or above it.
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

allprojects {
    repositories {
        google()
        mavenCentral()
    }
    dependencyLocking {
        lockAllConfigurations()
    }
    configurations.configureEach {
        resolutionStrategy.eachDependency {
            patchedVersions["${requested.group}:${requested.name}"]?.let { patched ->
                useVersion(patched)
                because("security fix: the version the Android Gradle Plugin brings is vulnerable")
            }
        }
    }
}

tasks.register("clean").configure {
    delete("build")
}

