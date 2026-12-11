use std::env;
use std::fs::File;
use std::io::{self, BufRead, BufReader, BufWriter, Write};

fn main() -> io::Result<()> {
    let path = env::args_os().nth(1).ok_or_else(|| io::Error::other("missing log path"))?;
    let mut reader = BufReader::with_capacity(1024 * 1024, File::open(path)?);
    let mut output = BufWriter::with_capacity(1024 * 1024, io::stdout().lock());
    let mut line = Vec::new();
    while reader.read_until(b'\n', &mut line)? != 0 {
        if line.last() == Some(&b'\n') {
            output.write_all(&line)?;
        }
        line.clear();
    }
    output.flush()
}
