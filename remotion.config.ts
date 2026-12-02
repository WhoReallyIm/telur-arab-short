import { Config } from "@remotion/cli/config";

// GitHub Actions tidak punya GPU: swangle = WebGL perangkat lunak (ANGLE + SwiftShader).
Config.setChromiumOpenGlRenderer("swangle");
Config.setVideoImageFormat("png"); // frame tanpa artefak JPEG sebelum dikodekan h264
Config.setOverwriteOutput(true);
Config.setDelayRenderTimeoutInMilliseconds(240000); // frame pertama membangun dunia + shader di renderer perangkat lunak
