function add(a, b) {
  return a + b;
}

function reverseString(text) {
  return text.split('').reverse().join('');
}

// Forgot about capital letters
function isPalindrome(text) {
  return text === text.split('').reverse().join('');
}

function fizzBuzz(n) {
  const out = [];
  for (let i = 1; i <= n; i++) {
    let word = '';
    if (i % 3 === 0) word += 'Fizz';
    if (i % 5 === 0) word += 'Buzz';
    out.push(word || String(i));
  }
  return out;
}

// TODO: countVowels

module.exports = { add, reverseString, isPalindrome, fizzBuzz };
