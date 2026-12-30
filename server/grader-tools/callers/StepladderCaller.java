import java.io.ByteArrayOutputStream;
import java.io.DataInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.lang.reflect.Array;
import java.lang.reflect.InvocationTargetException;
import java.lang.reflect.Method;
import java.lang.reflect.Modifier;
import java.lang.reflect.ParameterizedType;
import java.lang.reflect.Type;
import java.math.BigDecimal;
import java.math.BigInteger;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

/**
 * Calls static methods in a student's class. Run in the student's container by
 * `submission call`, with the class of the student's file as its argument and the calls on
 * its input (see TOKENS in the command).
 */
public class StepladderCaller {
    private static final int MAX_DEPTH = 50;
    private static OutputStream results;

    private static class Unsupported extends Exception {
        Unsupported(String message) {
            super(message);
        }
    }

    // ---- What arrives ----

    private static String line(InputStream in) throws IOException {
        ByteArrayOutputStream text = new ByteArrayOutputStream();
        for (int c = in.read(); c != '\n'; c = in.read()) {
            if (c < 0) throw new IOException("The calls ended early");
            text.write(c);
        }
        return text.toString(StandardCharsets.UTF_8);
    }

    private static Object read(DataInputStream in) throws IOException {
        String token = line(in);
        String rest = token.length() > 2 ? token.substring(2) : "";
        switch (token.charAt(0)) {
            case 'n':
                return null;
            case 't':
                return true;
            case 'f':
                return false;
            case 'i':
                return new BigInteger(rest);
            case 'd':
                return Double.valueOf(rest);
            case 's': {
                byte[] text = new byte[Integer.parseInt(rest)];
                in.readFully(text);
                in.read();
                return new String(text, StandardCharsets.UTF_8);
            }
            case 'l': {
                List<Object> list = new ArrayList<>();
                for (int left = Integer.parseInt(rest); left > 0; left--) list.add(read(in));
                return list;
            }
            default: {
                Map<String, Object> map = new LinkedHashMap<>();
                for (int left = Integer.parseInt(rest); left > 0; left--) {
                    String key = (String) read(in);
                    map.put(key, read(in));
                }
                return map;
            }
        }
    }

    // ---- Arguments to the method's own types ----

    /** How far a parameter type is from the argument, for picking between overloads. */
    private static int distance = 0;

    private static Object convert(Object value, Type type) throws Unsupported {
        Type[] inner = {};
        Class<?> to;
        if (type instanceof ParameterizedType generic) {
            inner = generic.getActualTypeArguments();
            to = (Class<?>) generic.getRawType();
        } else {
            to = type instanceof Class<?> known ? known : Object.class;
        }
        if (value == null) {
            if (to.isPrimitive()) throw mismatch("null", to);
            return null;
        }
        if (value instanceof BigInteger number) {
            if (to == int.class || to == Integer.class) return exact(number, 31, to).intValue();
            distance += 1;
            if (to == long.class || to == Long.class) return exact(number, 63, to).longValue();
            if (to == BigInteger.class) return number;
            distance += 1;
            if (to == short.class || to == Short.class) return exact(number, 15, to).shortValue();
            if (to == byte.class || to == Byte.class) return exact(number, 7, to).byteValue();
            distance += 1;
            if (to == double.class || to == Double.class) return number.doubleValue();
            if (to == float.class || to == Float.class) return number.floatValue();
            if (to == BigDecimal.class) return new BigDecimal(number);
            distance += 1;
            if (to == Object.class || to == Number.class || to == Comparable.class) {
                if (number.bitLength() <= 31) return number.intValue();
                if (number.bitLength() <= 63) return number.longValue();
                return number;
            }
            throw mismatch("a whole number", to);
        }
        if (value instanceof Double number) {
            if (to == double.class || to.isAssignableFrom(Double.class)) return number;
            distance += 1;
            if (to == float.class || to == Float.class) return number.floatValue();
            if (to == BigDecimal.class) return BigDecimal.valueOf(number);
            throw mismatch("a decimal number", to);
        }
        if (value instanceof Boolean) {
            if (to == boolean.class || to.isAssignableFrom(Boolean.class)) return value;
            throw mismatch("true or false", to);
        }
        if (value instanceof String text) {
            if (to.isAssignableFrom(String.class)) return text;
            if ((to == char.class || to == Character.class) && text.length() == 1) {
                return text.charAt(0);
            }
            if (to == char[].class) return text.toCharArray();
            throw mismatch("text", to);
        }
        if (value instanceof List<?> list) {
            if (to.isArray()) {
                Object array = Array.newInstance(to.getComponentType(), list.size());
                for (int i = 0; i < list.size(); i++) {
                    Array.set(array, i, convert(list.get(i), to.getComponentType()));
                }
                return array;
            }
            Collection<Object> items = new ArrayList<>();
            for (Object item : list) {
                items.add(convert(item, inner.length == 1 ? inner[0] : Object.class));
            }
            if (to.isAssignableFrom(ArrayList.class)) return items;
            Object other = to == java.util.Set.class ? new java.util.LinkedHashSet<>(items)
                : to == java.util.LinkedList.class ? new java.util.LinkedList<>(items) : null;
            if (other != null) return other;
            throw mismatch("a list", to);
        }
        Map<String, Object> items = new LinkedHashMap<>();
        for (Map.Entry<?, ?> entry : ((Map<?, ?>) value).entrySet()) {
            Type of = inner.length == 2 ? inner[1] : Object.class;
            items.put((String) entry.getKey(), convert(entry.getValue(), of));
        }
        if (to.isAssignableFrom(LinkedHashMap.class)) return items;
        if (to == java.util.TreeMap.class || to == java.util.SortedMap.class) {
            return new java.util.TreeMap<>(items);
        }
        throw mismatch("an object", to);
    }

    private static BigInteger exact(BigInteger value, int bits, Class<?> to) throws Unsupported {
        if (value.bitLength() > bits) throw mismatch(value.toString(), to);
        return value;
    }

    private static Unsupported mismatch(String what, Class<?> to) {
        return new Unsupported(what + " can't be passed as " + to.getSimpleName());
    }

    // ---- What goes back ----

    private static void text(StringBuilder out, String value) {
        out.append('"');
        for (int i = 0; i < value.length(); i++) {
            char c = value.charAt(i);
            if (c == '"' || c == '\\') out.append('\\').append(c);
            else if (c < ' ' || c > '~') out.append(String.format("\\u%04x", (int) c));
            else out.append(c);
        }
        out.append('"');
    }

    private static void json(StringBuilder out, Object value, int depth) throws Unsupported {
        if (depth > MAX_DEPTH) {
            throw new Unsupported("a value nested more than " + MAX_DEPTH + " deep");
        }
        if (value instanceof Optional<?> optional) value = optional.orElse(null);
        if (value == null || value instanceof Boolean) {
            out.append(value);
        } else if (value instanceof String || value instanceof Character) {
            text(out, value.toString());
        } else if (value instanceof Double || value instanceof Float) {
            if (!Double.isFinite(((Number) value).doubleValue())) {
                throw new Unsupported(value + ", which JSON has no number for");
            }
            out.append(value);
        } else if (value instanceof Integer || value instanceof Long || value instanceof Short
            || value instanceof Byte || value.getClass() == BigInteger.class
            || value.getClass() == BigDecimal.class) {
            out.append(value);
        } else if (value.getClass().isArray()) {
            out.append('[');
            for (int i = 0; i < Array.getLength(value); i++) {
                if (i > 0) out.append(',');
                json(out, Array.get(value, i), depth + 1);
            }
            out.append(']');
        } else if (value instanceof List<?> list) {
            out.append('[');
            boolean first = true;
            for (Object item : list) {
                if (!first) out.append(',');
                first = false;
                json(out, item, depth + 1);
            }
            out.append(']');
        } else if (value instanceof Map<?, ?> map) {
            out.append('{');
            boolean first = true;
            for (Map.Entry<?, ?> entry : map.entrySet()) {
                if (!(entry.getKey() instanceof String key)) {
                    throw new Unsupported("a map whose keys aren't all text");
                }
                if (!first) out.append(',');
                first = false;
                text(out, key);
                out.append(':');
                json(out, entry.getValue(), depth + 1);
            }
            out.append('}');
        } else {
            throw new Unsupported("a value of type " + value.getClass().getSimpleName());
        }
    }

    private static void report(String status, String error, String message, String value)
        throws IOException {
        StringBuilder out = new StringBuilder("{\"status\":\"" + status + '"');
        if (error != null) {
            out.append(",\"error\":");
            text(out, error);
        }
        if (message != null) {
            out.append(",\"message\":");
            text(out, message.substring(0, Math.min(message.length(), 2000)));
        }
        if (value != null) out.append(",\"value\":").append(value);
        results.write(out.append("}\n").toString().getBytes(StandardCharsets.UTF_8));
        results.flush();
    }

    private static void failed(String status, Throwable err) throws IOException {
        String message;
        try {
            message = String.valueOf(err.getMessage());
        } catch (Throwable broken) {
            message = "";
        }
        String name = err.getClass().getSimpleName();
        report(status, name.isEmpty() ? err.getClass().getName() : name, message, null);
    }

    // ---- The call ----

    /** The class a name such as Outer.Inner means: next to the student's, or inside it. */
    private static Class<?> findClass(String main, String name) {
        String folder = main.contains(".") ? main.substring(0, main.lastIndexOf('.') + 1) : "";
        String nested = name.replace('.', '$');
        for (String option : new String[] {folder + nested, main + '$' + nested, name}) {
            try {
                return Class.forName(option);
            } catch (ClassNotFoundException | NoClassDefFoundError err) {
                // Not that one
            }
        }
        return null;
    }

    private static void call(String main, String name, List<?> args) throws Exception {
        int dot = name.lastIndexOf('.');
        Class<?> owner;
        try {
            owner = dot < 0 ? Class.forName(main) : findClass(main, name.substring(0, dot));
        } catch (Throwable err) {
            Throwable cause = err.getCause();
            failed("loadError", err instanceof ExceptionInInitializerError && cause != null ? cause : err);
            return;
        }
        String method = name.substring(dot + 1);
        boolean found = false;
        Method best = null;
        Object[] bestArgs = null;
        int bestDistance = Integer.MAX_VALUE;
        String problem = null;
        for (Method option : owner == null ? new Method[0] : owner.getDeclaredMethods()) {
            if (!option.getName().equals(method) || option.isSynthetic()) continue;
            if (!Modifier.isStatic(option.getModifiers())) {
                problem = name + " isn't static";
                continue;
            }
            found = true;
            Type[] types = option.getGenericParameterTypes();
            if (types.length != args.size()) {
                if (problem == null) {
                    problem = name + " takes " + types.length + " arguments, not " + args.size();
                }
                continue;
            }
            try {
                distance = 0;
                Object[] converted = new Object[types.length];
                for (int i = 0; i < types.length; i++) converted[i] = convert(args.get(i), types[i]);
                if (distance < bestDistance) {
                    best = option;
                    bestArgs = converted;
                    bestDistance = distance;
                }
            } catch (Unsupported err) {
                problem = err.getMessage();
            }
        }
        if (best == null) {
            if (!found && problem == null) problem = "there is no static method called " + name;
            report(found ? "badArguments" : "notFound", null, problem, null);
            return;
        }
        Object value;
        try {
            best.setAccessible(true);
            value = best.invoke(null, bestArgs);
        } catch (InvocationTargetException err) {
            failed("threw", err.getCause());
            return;
        } catch (ExceptionInInitializerError err) {
            failed("loadError", err.getCause() == null ? err : err.getCause());
            return;
        }
        StringBuilder out = new StringBuilder();
        try {
            json(out, value, 0);
        } catch (Unsupported err) {
            report("unsupportedValue", null, name + " returned " + err.getMessage(), null);
            return;
        }
        report("returned", null, null, out.toString());
    }

    public static void main(String[] argv) throws Exception {
        results = new FileOutputStream("/dev/fd/" + System.getenv("STEPLADDER_RESULTS"));
        List<?> calls = (List<?>) read(new DataInputStream(new java.io.BufferedInputStream(System.in)));
        for (Object item : calls) {
            List<?> pair = (List<?>) item;
            call(argv[0], (String) pair.get(0), (List<?>) pair.get(1));
        }
        System.out.flush();
        // Without waiting for threads the student's code left running
        Runtime.getRuntime().halt(0);
    }
}
