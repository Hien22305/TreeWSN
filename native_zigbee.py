# pioarduino 55.03.35 adds a remote radio archive in addition to the native C6 stack.
# Keep the ED/ZCZR selection and the native radio supplied by the framework.
Import("env")
if env.BoardConfig().get("build.mcu") == "esp32c6":
    env.Replace(LIBS=[lib for lib in env.get("LIBS", [])
                      if "zboss_port.remote" not in str(lib)])
