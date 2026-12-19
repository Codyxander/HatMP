plugins {
    `kotlin-dsl`
}

gradlePlugin {
    plugins {
        create("pluginsForCoolKids") {
            id = "rust"
            implementationClass = "RustPlugin"
        }
    }
}

repositories {
    google()
    mavenCentral()
}

dependencies {
    compileOnly(gradleApi())
    implementation("com.android.tools.build:gradle:9.5.1")
    // Align with build.gradle.kts: without it, AGP pulls kotlin-gradle-plugin 2.2.10 (without JvmTarget.JVM_25)
    implementation("org.jetbrains.kotlin:kotlin-gradle-plugin:2.4.21")
}

dependencyLocking {
    lockAllConfigurations()
}

// Supply-chain fixes (OSV-Scanner, 2026-12-19). buildSrc is a separate build, so the list in the root
// build.gradle.kts does not reach it. These libraries come from the Android Gradle Plugin, so they are
// forced here; refresh the lock file with `./gradlew :app:dependencies --write-locks`. Remove an entry
// once the Android Gradle Plugin ships a version at or above it.
val patchedVersions = mapOf(
    "org.bouncycastle:bcprov-jdk18on" to "1.87",
    "org.bouncycastle:bcpkix-jdk18on" to "1.87",
    "org.bouncycastle:bcutil-jdk18on" to "1.87",
    "com.google.guava:guava" to "33.8.0-jre",
    "org.apache.commons:commons-lang3" to "3.22.0",
    "org.bitbucket.b_c:jose4j" to "0.9.7",
    "org.jdom:jdom2" to "2.0.6.1",
)

configurations.configureEach {
    resolutionStrategy.eachDependency {
        patchedVersions["${requested.group}:${requested.name}"]?.let { patched ->
            useVersion(patched)
            because("security fix: the version the Android Gradle Plugin brings is vulnerable")
        }
    }
}

