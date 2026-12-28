plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "com.wrenchbrowse.app"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.wrenchbrowse.app"
        minSdk = 29
        targetSdk = 34
        versionCode = 11000
        versionName = "1.10.0"
    }

    buildFeatures {
        buildConfig = true
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }

    val ksPath = System.getenv("WB_KEYSTORE_PATH")
    val ksPass = System.getenv("WB_KEYSTORE_PASSWORD")
    val ksAlias = System.getenv("WB_KEY_ALIAS")
    val ksKeyPass = System.getenv("WB_KEY_PASSWORD")

    signingConfigs {
        if (!ksPath.isNullOrBlank() && file(ksPath).exists() && !ksPass.isNullOrBlank() && !ksAlias.isNullOrBlank()) {
            create("release") {
                storeFile = file(ksPath)
                storePassword = ksPass
                keyAlias = ksAlias
                keyPassword = ksKeyPass ?: ksPass
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            signingConfig = signingConfigs.findByName("release")
        }
        debug {
            applicationIdSuffix = ".debug"
        }
    }

    // Donation addresses come from the one shared app/donations.json, copied in at build time.
    sourceSets["main"].assets.srcDir(layout.buildDirectory.dir("generated/donationsAssets"))

    testOptions {
        unitTests.isReturnDefaultValues = true
    }
}

val syncDonationsAssets by tasks.registering(Copy::class) {
    from(rootProject.file("../app/donations.json"))
    into(layout.buildDirectory.dir("generated/donationsAssets"))
}

tasks.named("preBuild") {
    dependsOn(syncDonationsAssets)
}

dependencies {
    testImplementation("junit:junit:4.13.2")
}
