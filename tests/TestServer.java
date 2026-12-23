import java.io.*;
import java.nio.file.*;
import java.util.jar.*;

public class TestServer {
    public static void main(String[] args) throws Exception {
        if (args.length == 2 && args[0].equals("build")) {
            Manifest manifest = new Manifest();
            manifest.getMainAttributes().putValue("Manifest-Version", "1.0");
            manifest.getMainAttributes().putValue("Main-Class", "TestServer");
            try (JarOutputStream jar = new JarOutputStream(Files.newOutputStream(Path.of(args[1])), manifest)) {
                jar.putNextEntry(new JarEntry("TestServer.class"));
                TestServer.class.getResourceAsStream("/TestServer.class").transferTo(jar);
                jar.closeEntry();
                jar.putNextEntry(new JarEntry("padding"));
                byte[] data = new byte[12000];
                new java.util.Random(42).nextBytes(data);
                jar.write(data);
            }
            return;
        }
        System.out.println("Fixture ready CPU=" + Runtime.getRuntime().availableProcessors());
        BufferedReader input = new BufferedReader(new InputStreamReader(System.in));
        String line;
        while ((line = input.readLine()) != null) {
            if (line.equals("stop")) return;
            if (line.equals("crash")) System.exit(42);
            System.out.println("Echo " + line);
        }
    }
}
