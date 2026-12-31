// Calls functions in a student's Go package. build.py adds this to a copy of the package as a
// test file, so it works even when the package is main, and lists the functions below.
package PACKAGE

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"math"
	"os"
	"reflect"
	"strconv"
	"testing"
)

const stepladderMaxDepth = 50

var stepladderResults *os.File

type stepladderCall struct {
	Function string
	Args     []json.RawMessage
}

func stepladderReport(status string, fields map[string]any) {
	fields["status"] = status
	line, _ := json.Marshal(fields)
	stepladderResults.Write(append(line, '\n'))
}

// Checks what encoding/json would change without saying so: structs, bytes and map keys
func stepladderCheck(value reflect.Value, depth int) error {
	if depth > stepladderMaxDepth {
		return fmt.Errorf("a value nested more than %d deep", stepladderMaxDepth)
	}
	if !value.IsValid() {
		return nil
	}
	switch value.Kind() {
	case reflect.Interface, reflect.Pointer:
		if value.IsNil() {
			return nil
		}
		return stepladderCheck(value.Elem(), depth+1)
	case reflect.Slice, reflect.Array:
		for i := 0; i < value.Len(); i++ {
			if err := stepladderCheck(value.Index(i), depth+1); err != nil {
				return err
			}
		}
		return nil
	case reflect.Map:
		if value.Type().Key().Kind() != reflect.String {
			return fmt.Errorf("a map whose keys aren't text")
		}
		for _, key := range value.MapKeys() {
			if err := stepladderCheck(value.MapIndex(key), depth+1); err != nil {
				return err
			}
		}
		return nil
	case reflect.Float32, reflect.Float64:
		if math.IsNaN(value.Float()) || math.IsInf(value.Float(), 0) {
			return fmt.Errorf("%v, which JSON has no number for", value.Float())
		}
		return nil
	case reflect.Struct, reflect.Func, reflect.Chan, reflect.Complex64, reflect.Complex128, reflect.UnsafePointer:
		return fmt.Errorf("a value of type %s", value.Type())
	}
	return nil
}

// A plain copy, in which a slice of bytes is a list of numbers, a nil slice is an empty list and
// a type's own MarshalJSON isn't used
func stepladderPlain(value reflect.Value) any {
	if !value.IsValid() {
		return nil
	}
	switch value.Kind() {
	case reflect.Interface, reflect.Pointer:
		if value.IsNil() {
			return nil
		}
		return stepladderPlain(value.Elem())
	case reflect.Slice, reflect.Array:
		list := make([]any, value.Len())
		for i := range list {
			list[i] = stepladderPlain(value.Index(i))
		}
		return list
	case reflect.Map:
		items := map[string]any{}
		for _, key := range value.MapKeys() {
			items[key.String()] = stepladderPlain(value.MapIndex(key))
		}
		return items
	case reflect.Bool:
		return value.Bool()
	case reflect.String:
		return value.String()
	case reflect.Float32:
		return json.Number(strconv.FormatFloat(value.Float(), 'g', -1, 32))
	case reflect.Float64:
		return value.Float()
	case reflect.Uint, reflect.Uint8, reflect.Uint16, reflect.Uint32, reflect.Uint64, reflect.Uintptr:
		return value.Uint()
	}
	return value.Int()
}

func stepladderRun(function any, call stepladderCall) {
	defer func() {
		if problem := recover(); problem != nil {
			stepladderReport("threw", map[string]any{"error": "panic", "message": fmt.Sprint(problem)})
		}
	}()
	target := reflect.ValueOf(function)
	kind := target.Type()
	if (!kind.IsVariadic() && len(call.Args) != kind.NumIn()) || (kind.IsVariadic() && len(call.Args) < kind.NumIn()-1) {
		stepladderReport("badArguments", map[string]any{
			"message": fmt.Sprintf("%s takes %d arguments, not %d", call.Function, kind.NumIn(), len(call.Args)),
		})
		return
	}
	var args []reflect.Value
	for i, raw := range call.Args {
		var to reflect.Type
		if kind.IsVariadic() && i >= kind.NumIn()-1 {
			to = kind.In(kind.NumIn() - 1).Elem()
		} else {
			to = kind.In(i)
		}
		made := reflect.New(to)
		var err error
		if to.Kind() == reflect.Int32 && len(raw) > 0 && raw[0] == '"' {
			// A rune, as one character
			var text string
			err = json.Unmarshal(raw, &text)
			if letters := []rune(text); err == nil && len(letters) == 1 {
				made.Elem().SetInt(int64(letters[0]))
			} else if err == nil {
				err = fmt.Errorf("an argument should be one character")
			}
		} else {
			err = json.Unmarshal(raw, made.Interface())
		}
		if err != nil {
			stepladderReport("badArguments", map[string]any{"message": err.Error()})
			return
		}
		args = append(args, made.Elem())
	}
	returned := target.Call(args)
	if last := len(returned) - 1; last >= 0 && kind.Out(last) == reflect.TypeOf((*error)(nil)).Elem() {
		if !returned[last].IsNil() {
			err := returned[last].Interface().(error)
			stepladderReport("threw", map[string]any{"error": fmt.Sprintf("%T", err), "message": err.Error()})
			return
		}
		returned = returned[:last]
	}
	values := make([]any, len(returned))
	for i, value := range returned {
		if err := stepladderCheck(value, 0); err != nil {
			stepladderReport("unsupportedValue", map[string]any{"message": call.Function + " returned " + err.Error()})
			return
		}
		values[i] = stepladderPlain(value)
	}
	var value any = values
	if len(values) == 0 {
		value = nil
	} else if len(values) == 1 {
		value = values[0]
	}
	stepladderReport("returned", map[string]any{"value": value})
}

func TestMain(*testing.M) {
	fd, _ := strconv.Atoi(os.Getenv("STEPLADDER_RESULTS"))
	os.Unsetenv("STEPLADDER_RESULTS")
	stepladderResults = os.NewFile(uintptr(fd), "results")
	input, _ := io.ReadAll(os.Stdin)
	var calls []stepladderCall
	if err := json.NewDecoder(bytes.NewReader(input)).Decode(&calls); err != nil {
		panic(err)
	}
	for _, call := range calls {
		function, found := stepladderFunctions[call.Function]
		if !found {
			stepladderReport("notFound", map[string]any{"message": "there is no function called " + call.Function})
			continue
		}
		stepladderRun(function, call)
	}
	os.Exit(0)
}

var stepladderFunctions = map[string]any{
	/*FUNCTIONS*/
}
